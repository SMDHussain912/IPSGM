from __future__ import annotations

import tkinter as tk
from tkinter import filedialog, messagebox, ttk

try:
    import customtkinter as ctk
except ImportError:
    ctk = None

from ipsgm.services.college_service import CollegeService
from ipsgm.services.participant_workbook_parser import ParticipantWorkbookParser
from ipsgm.services.participant_data_validator import ParticipantDataValidator

FORM_FIELDS = [
    ("college_code", "College Code"),
    ("name", "College Name"),
    ("district", "District"),
    ("address", "Address"),
    ("contact_person", "Contact Person"),
    ("contact_phone", "Contact Phone"),
    ("contact_email", "Contact Email"),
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
        ctk.CTkLabel(main, text="Register and maintain participating polytechnic colleges.").pack(anchor="w", pady=(2, 14))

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
        self.count_label = ctk.CTkLabel(toolbar, text="0 colleges")
        self.count_label.pack(side="right")

        table_frame = ctk.CTkFrame(main)
        table_frame.pack(fill="both", expand=True)
        columns = ("code", "name", "district", "contact", "phone", "email")
        self.table = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        headings = {
            "code": ("College Code", 115),
            "name": ("College Name", 260),
            "district": ("District", 140),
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

    def inspect_excel_workbook(self):
        path = filedialog.askopenfilename(
            parent=self,
            title="Select a college registration workbook",
            filetypes=[("Excel workbooks", "*.xlsx *.xlsm"), ("All files", "*.*")],
        )
        if not path:
            return
        try:
            result = ParticipantWorkbookParser().inspect(path)
        except Exception as exc:
            messagebox.showerror("Workbook inspection failed", str(exc), parent=self)
            return

        preview = ctk.CTkToplevel(self)
        preview.title(f"Participant Import Preview - {result['file_name']}")
        preview.geometry("1000x700")
        preview.transient(self)
        ctk.CTkLabel(preview, text=result["file_name"], font=ctk.CTkFont(size=18, weight="bold")).pack(anchor="w", padx=16, pady=(14, 4))
        ctk.CTkLabel(preview, text="Automatic structure detection and suggested mappings. Nothing is saved to the database.", wraplength=940).pack(anchor="w", padx=16, pady=(0, 10))
        output = ctk.CTkTextbox(preview)
        output.pack(fill="both", expand=True, padx=16, pady=(0, 16))
        for sheet in result["sheets"]:
            output.insert("end", f"WORKSHEET: {sheet['sheet']}\n")
            output.insert("end", f"Status: {sheet['status']} | Header row: {sheet['header_row']} | Records detected: {sheet.get('record_count', 0)}\n")
            validation = ParticipantDataValidator().validate(sheet.get("records", []))
            summary = validation["summary"]
            output.insert("end", f"Validation: {summary['valid']} valid | {summary['invalid']} invalid | {summary['warnings']} with warnings\n")
            for mapping in sheet.get("mappings", []):
                output.insert("end", f"  {mapping['source_header']}  ->  {mapping['target_field']}  ({mapping['confidence']:.0%}, {mapping['method']})\n")
            if sheet.get("unmapped_columns"):
                output.insert("end", "  Needs mapping: " + ", ".join(sheet["unmapped_columns"]) + "\n")
            for item in validation["records"][:10]:
                record = item["record"]
                output.insert("end", f"  [{item['status'].upper()}] " + " | ".join(f"{key}: {value}" for key, value in record.items()) + "\n")
                for error in item["errors"]:
                    output.insert("end", f"      ERROR: {error}\n")
                for warning in item["warnings"]:
                    output.insert("end", f"      REVIEW: {warning}\n")
            output.insert("end", "\n")
        output.configure(state="disabled")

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
