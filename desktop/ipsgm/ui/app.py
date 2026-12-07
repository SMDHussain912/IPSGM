from __future__ import annotations

import tkinter as tk
import threading
from tkinter import filedialog, messagebox, ttk

try:
    import customtkinter as ctk
except ImportError:
    ctk = None

from ipsgm.services.college_service import CollegeService
from ipsgm.ui.management_windows import EventManagementWindow, FeeSummaryWindow, ImportHistoryWindow, ParticipantAssignmentWindow, EventPreferenceReviewWindow, RoomManagementWindow, EventResultsWindow, StaffManagementWindow, StudentManagementWindow
from ipsgm.services.participant_workbook_parser import ParticipantWorkbookParser
from ipsgm.services.participant_data_validator import ParticipantDataValidator
from ipsgm.services.participant_mapping_service import ParticipantMappingService, FIELD_LABELS
from ipsgm.services.participant_import_service import ParticipantImportService
from ipsgm.database.connection import get_connection
from ipsgm.services.local_mapping_assistant import LocalMappingAssistant, LocalModelError

FORM_FIELDS = [
    ("college_code", "College Code"),
    ("name", "College Name"),
    ("district", "District"),
    ("address", "Address"),
    ("contact_person", "Contact Person"),
    ("contact_phone", "Contact Phone"),
    ("contact_email", "Contact Email"),
    ("student_strength", "Total Student Strength"),
]


class IPSGMApplication(ctk.CTk if ctk else tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("IPSGM Management")
        self.geometry("1180x760")
        self.minsize(980, 650)
        self.colleges = CollegeService()
        self.selected_college_id: int | None = None
        self.entries: dict[str, object] = {}

        if ctk:
            ctk.set_appearance_mode("System")
            ctk.set_default_color_theme("blue")
            self._build_ui()
            self.refresh_colleges()
        else:
            tk.Label(self, text="IPSGM MANAGEMENT", font=("Arial", 22, "bold")).pack(pady=30)
            tk.Label(self, text="Install dependencies: pip install -r requirements.txt").pack()

    def _build_ui(self):
        header = ctk.CTkFrame(self, corner_radius=0)
        header.pack(fill="x")
        ctk.CTkLabel(header, text="IPSGM MANAGEMENT", font=ctk.CTkFont(size=24, weight="bold")).pack(side="left", padx=24, pady=18)
        ctk.CTkLabel(header, text="OFFLINE DESKTOP · SQLITE", font=ctk.CTkFont(size=12)).pack(side="right", padx=24)

        main = ctk.CTkFrame(self, fg_color="transparent")
        main.pack(fill="both", expand=True, padx=22, pady=18)
        ctk.CTkLabel(main, text="College Management", font=ctk.CTkFont(size=25, weight="bold")).pack(anchor="w")
        ctk.CTkLabel(main, text="Add and maintain participating polytechnic colleges.").pack(anchor="w", pady=(2, 14))

        form = ctk.CTkFrame(main)
        form.pack(fill="x", pady=(0, 14))
        for index, (key, label) in enumerate(FORM_FIELDS):
            row, col = divmod(index, 4)
            cell = ctk.CTkFrame(form, fg_color="transparent")
            cell.grid(row=row, column=col, sticky="ew", padx=9, pady=8)
            ctk.CTkLabel(cell, text=label).pack(anchor="w")
            entry = ctk.CTkEntry(cell, placeholder_text=label, width=230)
            entry.pack(fill="x", pady=(3, 0))
            self.entries[key] = entry
            form.grid_columnconfigure(col, weight=1)

        actions = ctk.CTkFrame(form, fg_color="transparent")
        actions.grid(row=2, column=0, columnspan=4, sticky="w", padx=8, pady=(4, 8))
        ctk.CTkButton(actions, text="Save College", command=self.save_college, width=130).pack(side="left", padx=(0, 8))
        ctk.CTkButton(actions, text="Clear Form", command=self.clear_form, width=110, fg_color="gray").pack(side="left", padx=4)
        ctk.CTkButton(actions, text="Deactivate Selected", command=self.deactivate_selected, width=165, fg_color="#A33B3B", hover_color="#822D2D").pack(side="left", padx=4)

        toolbar = ctk.CTkFrame(main, fg_color="transparent")
        toolbar.pack(fill="x", pady=(0, 8))
        self.search_entry = ctk.CTkEntry(toolbar, placeholder_text="Search code, college name or district", width=340)
        self.search_entry.pack(side="left")
        self.search_entry.bind("<KeyRelease>", lambda _event: self.refresh_colleges())
        ctk.CTkButton(toolbar, text="Refresh", command=self.refresh_colleges, width=90).pack(side="left", padx=8)
        ctk.CTkButton(toolbar, text="Inspect Excel Workbook", command=self.inspect_excel_workbook, width=180).pack(side="left", padx=4)
        ctk.CTkButton(toolbar, text="Participants", command=self.open_student_management, width=100).pack(side="left", padx=4)
        ctk.CTkButton(toolbar, text="Events", command=self.open_event_management, width=90).pack(side="left", padx=4)
        ctk.CTkButton(toolbar, text="Import History", command=self.open_import_history, width=130).pack(side="left", padx=4)
        ctk.CTkButton(toolbar, text="Assignments", command=self.open_assignments, width=110).pack(side="left", padx=4)
        self.count_label = ctk.CTkLabel(toolbar, text="0 colleges")
        self.count_label.pack(side="right")

        toolbar2 = ctk.CTkFrame(main, fg_color="transparent")
        toolbar2.pack(fill="x", pady=(0, 8))
        ctk.CTkButton(toolbar2, text="Event Choices", command=self.open_event_preferences, width=130).pack(side="left", padx=4)
        ctk.CTkButton(toolbar2, text="Faculty & Staff", command=self.open_staff_management, width=150).pack(side="left", padx=4)
        ctk.CTkButton(toolbar2, text="Fees", command=self.open_fee_summary, width=90).pack(side="left", padx=4)
        ctk.CTkButton(toolbar2, text="Rooms", command=self.open_room_management, width=100).pack(side="left", padx=4)
        ctk.CTkButton(toolbar2, text="Results & Points", command=self.open_event_results, width=150).pack(side="left", padx=4)
        table_frame = ctk.CTkFrame(main)
        table_frame.pack(fill="both", expand=True)
        columns = ("code", "name", "district", "strength", "contact", "phone", "email")
        self.table = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        headings = {
            "code": ("College Code", 115),
            "name": ("College Name", 260),
            "district": ("District", 140),
            "strength": ("Student Strength", 115),
            "contact": ("Contact Person", 160),
            "phone": ("Phone", 130),
            "email": ("Email", 210),
        }
        for column, (label, width) in headings.items():
            self.table.heading(column, text=label)
            self.table.column(column, width=width, minwidth=80, anchor="w")
        scrollbar = ttk.Scrollbar(table_frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scrollbar.set)
        self.table.pack(side="left", fill="both", expand=True, padx=(10, 0), pady=10)
        scrollbar.pack(side="right", fill="y", padx=(0, 8), pady=10)
        self.table.bind("<<TreeviewSelect>>", self.on_select)

        ctk.CTkLabel(main, text="Select a row to edit it. Deactivation is a soft delete; records remain in the database.", text_color=("gray40", "gray70")).pack(anchor="w", pady=(8, 0))

    def open_student_management(self):
        StudentManagementWindow(self)

    def open_event_management(self):
        EventManagementWindow(self)

    def open_import_history(self):
        ImportHistoryWindow(self)

    def open_assignments(self):
        ParticipantAssignmentWindow(self)

    def open_event_preferences(self):
        EventPreferenceReviewWindow(self)

    def open_staff_management(self):
        StaffManagementWindow(self)

    def open_fee_summary(self):
        FeeSummaryWindow(self)

    def open_room_management(self):
        RoomManagementWindow(self)

    def open_event_results(self):
        EventResultsWindow(self)

    def inspect_excel_workbook(self):
        path = filedialog.askopenfilename(
            parent=self,
            title="Select a college participant workbook",
            filetypes=[("Excel workbooks", "*.xlsx *.xlsm"), ("All files", "*.*")],
        )
        if not path:
            return
        try:
            result = ParticipantWorkbookParser().inspect(path)
        except Exception as exc:
            messagebox.showerror("Workbook inspection failed", str(exc), parent=self)
            return

        usable_sheets = [sheet for sheet in result["sheets"] if sheet.get("source_columns")]
        if not usable_sheets:
            messagebox.showwarning("No participant table", "No worksheet with a detectable table was found.", parent=self)
            return

        dialog = ctk.CTkToplevel(self)
        dialog.title(f"Map Participant Columns - {result['file_name']}")
        dialog.geometry("1100x780")
        dialog.transient(self)
        dialog.grab_set()

        ctk.CTkLabel(dialog, text="Participant Import Mapping", font=ctk.CTkFont(size=21, weight="bold")).pack(anchor="w", padx=18, pady=(16, 4))
        ctk.CTkLabel(dialog, text="Review the detected columns, choose the matching participant field, then validate the preview. Nothing is imported yet.", wraplength=1040).pack(anchor="w", padx=18, pady=(0, 12))

        sheet_bar = ctk.CTkFrame(dialog, fg_color="transparent")
        sheet_bar.pack(fill="x", padx=18, pady=(0, 8))
        ctk.CTkLabel(sheet_bar, text="Worksheet").pack(side="left", padx=(0, 10))
        sheet_names = [sheet["sheet"] for sheet in usable_sheets]
        selected_sheet = tk.StringVar(value=sheet_names[0])
        sheet_picker = ctk.CTkOptionMenu(sheet_bar, values=sheet_names, variable=selected_sheet, width=260)
        sheet_picker.pack(side="left")

        college_bar = ctk.CTkFrame(dialog, fg_color="transparent")
        college_bar.pack(fill="x", padx=18, pady=(0, 8))
        ctk.CTkLabel(college_bar, text="Import under college").pack(side="left", padx=(0, 10))
        college_rows = self.colleges.list_colleges()
        college_options = {
            f"{row['college_code']} · {row['name']}": row["id"] for row in college_rows
        }
        college_var = tk.StringVar(value=next(iter(college_options), "No active colleges"))
        college_picker = ctk.CTkOptionMenu(
            college_bar, values=list(college_options) or ["No active colleges"],
            variable=college_var, width=360,
            state="normal" if college_options else "disabled",
        )
        college_picker.pack(side="left")
        latest_validation = {"data": None, "sheet": None}

        mapping_frame = ctk.CTkScrollableFrame(dialog, height=300)
        mapping_frame.pack(fill="x", padx=18, pady=6)
        preview_box = ctk.CTkTextbox(dialog, height=270)
        preview_box.pack(fill="both", expand=True, padx=18, pady=(8, 10))
        controls = ctk.CTkFrame(dialog, fg_color="transparent")
        controls.pack(fill="x", padx=18, pady=(0, 16))

        selectors = {}

        def selected_data():
            return next(sheet for sheet in usable_sheets if sheet["sheet"] == selected_sheet.get())

        def apply_sheet_gender(records):
            sheet_name = str(selected_data()["sheet"]).strip().casefold()
            default_gender = "Male" if sheet_name.startswith("boys") else "Female" if sheet_name.startswith("girls") else None
            if default_gender:
                for record in records:
                    if not record.get("gender"):
                        record["gender"] = default_gender
            return records

        def build_mapping_rows():
            for child in mapping_frame.winfo_children():
                child.destroy()
            selectors.clear()
            sheet = selected_data()
            ctk.CTkLabel(mapping_frame, text="Source column", font=ctk.CTkFont(weight="bold")).grid(row=0, column=0, sticky="w", padx=8, pady=6)
            ctk.CTkLabel(mapping_frame, text="Map to participant field", font=ctk.CTkFont(weight="bold")).grid(row=0, column=1, sticky="w", padx=8, pady=6)
            suggestions = {item["source_header"]: item for item in sheet.get("mappings", [])}
            default_fields_used = set()
            for row_index, column in enumerate(sheet["source_columns"], start=1):
                header = str(column["header"]).strip() or f"Unnamed column {column['index'] + 1}"
                ctk.CTkLabel(mapping_frame, text=header, width=360, anchor="w").grid(row=row_index, column=0, sticky="w", padx=8, pady=5)
                suggestion = suggestions.get(column["header"], {})
                suggested_field = suggestion.get("target_field", "")
                if suggested_field in default_fields_used:
                    suggested_field = ""
                if suggested_field:
                    default_fields_used.add(suggested_field)
                default = FIELD_LABELS.get(suggested_field, "Ignore column")
                options = ["Ignore column"] + list(FIELD_LABELS.values())
                variable = tk.StringVar(value=default)
                picker = ctk.CTkOptionMenu(mapping_frame, values=options, variable=variable, width=260)
                picker.grid(row=row_index, column=1, sticky="w", padx=8, pady=5)
                selectors[int(column["index"])] = variable
            mapping_frame.grid_columnconfigure(0, weight=1)

        def current_mapping():
            reverse = {label: field for field, label in FIELD_LABELS.items()}
            return {index: reverse.get(variable.get(), "") for index, variable in selectors.items()}

        def validate_preview():
            sheet = selected_data()
            try:
                records = apply_sheet_gender(ParticipantMappingService().map_rows(sheet["source_rows"], current_mapping()))
            except ValueError as exc:
                messagebox.showerror("Mapping error", str(exc), parent=dialog)
                return
            result_data = ParticipantDataValidator().validate(records)
            latest_validation["data"] = result_data
            latest_validation["sheet"] = sheet["sheet"]
            summary = result_data["summary"]
            preview_box.configure(state="normal")
            preview_box.delete("1.0", "end")
            preview_box.insert("end", f"WORKSHEET: {sheet['sheet']}\n")
            preview_box.insert("end", f"Detected header row: {sheet['header_row']}\n")
            preview_box.insert("end", f"Records: {summary['total']} | Valid: {summary['valid']} | Invalid: {summary['invalid']} | Warnings: {summary['warnings']}\n\n")
            for number, item in enumerate(result_data["records"][:30], start=1):
                preview_box.insert("end", f"{number}. [{item['status'].upper()}] {item['record']}\n")
                for error in item["errors"]:
                    preview_box.insert("end", f"   ERROR: {error}\n")
                for warning in item["warnings"]:
                    preview_box.insert("end", f"   REVIEW: {warning}\n")
            if summary["total"] > 30:
                preview_box.insert("end", f"\nShowing first 30 of {summary['total']} records.\n")
            preview_box.insert("end", "\nValid rows can be imported after you select the owning college. Existing PINs will be skipped.\n")
            preview_box.configure(state="disabled")

        model_bar = ctk.CTkFrame(dialog, fg_color="transparent")
        model_bar.pack(fill="x", padx=18, pady=(0, 8))
        ctk.CTkLabel(model_bar, text="Local AI model").pack(side="left", padx=(0, 8))
        model_options = {
            "Light · Qwen3.5 0.8B": "ggml-org/Qwen3.5-0.8B-GGUF",
            "Balanced · Qwen2.5 3B": "Qwen2.5-3B-Instruct",
        }
        selected_model = tk.StringVar(value="Light · Qwen3.5 0.8B")
        ctk.CTkOptionMenu(model_bar, values=list(model_options), variable=selected_model, width=230).pack(side="left")
        ai_status = ctk.CTkLabel(model_bar, text="Optional · local server only")
        ai_status.pack(side="left", padx=10)

        def request_ai_suggestions():
            sheet = selected_data()
            columns = sheet["source_columns"]
            rows = sheet["source_rows"][:5]
            model_id = model_options[selected_model.get()]
            ai_status.configure(text="Asking local model…")
            ai_button.configure(state="disabled")

            def worker():
                try:
                    suggestions = LocalMappingAssistant().suggest(columns, rows, model_id)
                    dialog.after(0, lambda: apply_ai_suggestions(suggestions))
                except LocalModelError as exc:
                    error_message = str(exc)
                    dialog.after(0, lambda message=error_message: ai_failed(message))
                except Exception as exc:
                    error_message = f"Unexpected AI error: {exc}"
                    dialog.after(0, lambda message=error_message: ai_failed(message))

            def apply_ai_suggestions(suggestions):
                used_fields = set()
                applied = 0
                reverse = {field: label for field, label in FIELD_LABELS.items()}
                for item in suggestions:
                    field = item["target_field"]
                    if item["confidence"] < 0.72 or field in used_fields:
                        continue
                    variable = selectors.get(item["index"])
                    if variable is None:
                        continue
                    variable.set(reverse[field])
                    used_fields.add(field)
                    applied += 1
                ai_status.configure(text=f"AI suggested {applied} mappings · review them")
                ai_button.configure(state="normal")
                validate_preview()

            def ai_failed(message):
                ai_status.configure(text="AI unavailable · automation still works")
                ai_button.configure(state="normal")
                messagebox.showwarning("Local AI unavailable", message, parent=dialog)

            threading.Thread(target=worker, daemon=True).start()

        ai_button = ctk.CTkButton(model_bar, text="AI Suggest", command=request_ai_suggestions, width=110)
        ai_button.pack(side="left", padx=6)
        ctk.CTkButton(controls, text="Validate Preview", command=validate_preview, width=150).pack(side="left")

        def import_valid_rows():
            college_id = college_options.get(college_var.get())
            if college_id is None:
                messagebox.showwarning("Select college", "Add and select an active college first.", parent=dialog)
                return
            # Rebuild from current selectors so changed mappings cannot import a stale preview.
            try:
                current_records = apply_sheet_gender(ParticipantMappingService().map_rows(
                    selected_data()["source_rows"], current_mapping()
                ))
                validation = ParticipantDataValidator().validate(current_records)
                latest_validation["data"] = validation
                latest_validation["sheet"] = selected_data()["sheet"]
            except ValueError as exc:
                messagebox.showerror("Mapping error", str(exc), parent=dialog)
                return
            valid_records = [
                item["record"] for item in validation["records"] if not item["errors"]
            ]
            invalid_count = validation["summary"]["invalid"]
            if not valid_records:
                messagebox.showwarning("Nothing to import", "This worksheet has no valid participant rows.", parent=dialog)
                return
            warnings = validation["summary"]["warnings"]
            confirmed = messagebox.askyesno(
                "Confirm participant import",
                f"College: {college_var.get()}\\nWorksheet: {selected_data()['sheet']}\\n"
                f"Valid rows: {len(valid_records)}\\nInvalid rows skipped: {invalid_count}\\n"
                f"Rows with warnings: {warnings}\\n\\n"
                "Existing PINs will be skipped. Import the valid rows?",
                parent=dialog,
            )
            if not confirmed:
                return
            try:
                with get_connection() as connection:
                    outcome = ParticipantImportService(connection).import_records(
                        college_id=college_id,
                        source_file=result["file_name"],
                        source_sheet=selected_data()["sheet"],
                        records=valid_records,
                        invalid_count=invalid_count,
                    )
                messagebox.showinfo(
                    "Import completed",
                    f"Inserted: {outcome['inserted']}\\n"
                    f"Existing PINs skipped: {len(outcome['duplicates'])}\\n"
                    f"Invalid rows skipped: {outcome['invalid']}\\n"
                    f"Event choices matched: {outcome['event_preferences']['matched']}\\n"
                    f"Event choices need review: {outcome['event_preferences']['unmatched']}\\n"
                    f"Batch ID: {outcome['batch_id']}",
                    parent=dialog,
                )
                preview_box.configure(state="normal")
                preview_box.insert("end", f"\\nIMPORT COMPLETE · {outcome['inserted']} inserted · "
                    f"{len(outcome['duplicates'])} duplicates skipped · {outcome['invalid']} invalid skipped\\n")
                preview_box.configure(state="disabled")
                import_button.configure(state="disabled")
            except Exception as exc:
                messagebox.showerror(
                    "Import failed",
                    f"No partial import was retained. Details: {exc}",
                    parent=dialog,
                )

        import_button = ctk.CTkButton(controls, text="Import Valid Rows", command=import_valid_rows, width=160)
        import_button.pack(side="left", padx=8)
        ctk.CTkButton(controls, text="Close", command=dialog.destroy, width=100, fg_color="gray").pack(side="right")
        sheet_picker.configure(command=lambda _value: (build_mapping_rows(), validate_preview()))
        build_mapping_rows()
        validate_preview()

    def _form_data(self):
        return {key: entry.get() for key, entry in self.entries.items()}

    def _set_form(self, data):
        for key, entry in self.entries.items():
            entry.delete(0, "end")
            entry.insert(0, data.get(key) or "")

    def clear_form(self):
        self.selected_college_id = None
        self._set_form({})
        for item in self.table.selection():
            self.table.selection_remove(item)

    def save_college(self):
        data = self._form_data()
        try:
            if self.selected_college_id is None:
                self.colleges.create_college(data)
                message = "College created successfully."
            else:
                self.colleges.update_college(self.selected_college_id, data)
                message = "College updated successfully."
            self.clear_form()
            self.refresh_colleges()
            messagebox.showinfo("IPSGM", message, parent=self)
        except ValueError as exc:
            messagebox.showerror("Validation error", str(exc), parent=self)
        except Exception:
            messagebox.showerror("Database error", "Could not save the college. Check the application log.", parent=self)

    def refresh_colleges(self):
        if not hasattr(self, "table"):
            return
        query = self.search_entry.get() if hasattr(self, "search_entry") else ""
        try:
            rows = self.colleges.list_colleges(query)
            self.table.delete(*self.table.get_children())
            for row in rows:
                self.table.insert("", "end", iid=str(row["id"]), values=(
                    row["college_code"], row["name"], row["district"] or "",
                    row["student_strength"] if row["student_strength"] is not None else "",
                    row["contact_person"] or "", row["contact_phone"] or "",
                    row["contact_email"] or "",
                ))
            self.count_label.configure(text=f"{len(rows)} colleges")
        except Exception:
            messagebox.showerror("Database error", "Could not load colleges. Check the application log.", parent=self)

    def on_select(self, _event=None):
        selection = self.table.selection()
        if not selection:
            return
        college_id = int(selection[0])
        row = self.colleges.get_college(college_id)
        if row:
            self.selected_college_id = college_id
            self._set_form(row)

    def deactivate_selected(self):
        selection = self.table.selection()
        if not selection:
            messagebox.showwarning("Select a college", "Select a college from the table first.", parent=self)
            return
        if not messagebox.askyesno("Confirm deactivation", "Deactivate this college? Its records will be retained.", parent=self):
            return
        try:
            self.colleges.deactivate_college(int(selection[0]))
            self.clear_form()
            self.refresh_colleges()
        except ValueError as exc:
            messagebox.showerror("Unable to deactivate", str(exc), parent=self)
