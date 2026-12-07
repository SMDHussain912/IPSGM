from __future__ import annotations

import tkinter as tk
from tkinter import messagebox, ttk

import customtkinter as ctk

from ipsgm.database.connection import get_connection
from ipsgm.repositories.student_repository import StudentRepository
from ipsgm.services.college_service import CollegeService
from ipsgm.services.event_service import EventService
from ipsgm.services.student_service import StudentService
from ipsgm.services.participant_assignment_service import ParticipantAssignmentService


class StudentManagementWindow(ctk.CTkToplevel):
    def __init__(self, master):
        super().__init__(master)
        self.title("Participant Management")
        self.geometry("1180x760")
        self.minsize(980, 650)
        self.college_service = CollegeService()
        self.colleges = self.college_service.list_colleges()
        self.college_lookup = {f"{row['college_code']} · {row['name']}": row["id"] for row in self.colleges}
        self.event_lookup = {}
        self.selected_student_id = None
        self._build()
        self.refresh_students()

    def _build(self):
        ctk.CTkLabel(self, text="Participant Management", font=ctk.CTkFont(size=24, weight="bold")).pack(anchor="w", padx=20, pady=(18, 3))
        ctk.CTkLabel(self, text="Manage participant records imported from college workbooks.").pack(anchor="w", padx=20, pady=(0, 12))

        form = ctk.CTkFrame(self)
        form.pack(fill="x", padx=20, pady=(0, 12))
        self.college_var = tk.StringVar(value=next(iter(self.college_lookup), ""))
        self.pin_entry = ctk.CTkEntry(form, placeholder_text="PIN number", state="disabled")
        self.name_entry = ctk.CTkEntry(form, placeholder_text="Participant name")
        self.dob_entry = ctk.CTkEntry(form, placeholder_text="DOB (YYYY-MM-DD)")
        self.branch_entry = ctk.CTkEntry(form, placeholder_text="Year / Branch")
        self.mobile_entry = ctk.CTkEntry(form, placeholder_text="Mobile")
        self.gender_var = tk.StringVar(value="Male")
        self.regular_var = tk.StringVar(value="Unknown")
        self.training_var = tk.StringVar(value="Unknown")
        self.training_schedule_var = tk.StringVar(value="Unknown")

        ctk.CTkLabel(form, text="College").grid(row=0, column=0, sticky="w", padx=8, pady=(10, 2))
        self.college_menu = ctk.CTkOptionMenu(form, values=list(self.college_lookup) or ["No colleges added"], variable=self.college_var, width=270, state="disabled")
        self.college_menu.grid(row=1, column=0, padx=8, pady=(0, 8), sticky="ew")
        for col, widget in enumerate((self.pin_entry, self.name_entry, self.dob_entry), start=1):
            widget.grid(row=1, column=col, padx=8, pady=(22, 8), sticky="ew")
        self.branch_entry.grid(row=1, column=4, padx=8, pady=(22, 8), sticky="ew")
        self.mobile_entry.grid(row=1, column=5, padx=8, pady=(22, 8), sticky="ew")
        ctk.CTkOptionMenu(form, values=["Male", "Female", "Other"], variable=self.gender_var, width=110).grid(row=2, column=1, padx=8, pady=8, sticky="w")
        ctk.CTkOptionMenu(form, values=["Yes", "No", "Unknown"], variable=self.regular_var, width=100).grid(row=2, column=2, padx=8, pady=8, sticky="w")
        ctk.CTkOptionMenu(form, values=["Yes", "No", "Unknown"], variable=self.training_var, width=100).grid(row=2, column=3, padx=8, pady=8, sticky="w")
        ctk.CTkOptionMenu(form, values=["Yes", "No", "Unknown"], variable=self.training_schedule_var, width=100).grid(row=2, column=4, padx=8, pady=8, sticky="w")
        for col, label in enumerate(("Gender", "Regular student?", "Industrial training?", "Training in academic schedule?"), start=1):
            ctk.CTkLabel(form, text=label).grid(row=3, column=col, sticky="w", padx=8, pady=(0, 8))
        for col in range(6):
            form.grid_columnconfigure(col, weight=1)

        actions = ctk.CTkFrame(form, fg_color="transparent")
        actions.grid(row=4, column=0, columnspan=6, sticky="w", padx=8, pady=(0, 10))
        self.save_button = ctk.CTkButton(actions, text="Select a Participant to Edit", command=self.save_student, state="disabled")
        self.save_button.pack(side="left", padx=(0, 8))
        ctk.CTkButton(actions, text="Deactivate Selected", command=self.deactivate_selected, fg_color="#A33B3B").pack(side="left", padx=4)
        ctk.CTkButton(actions, text="Clear", command=self.clear_form, fg_color="gray").pack(side="left", padx=4)

        toolbar = ctk.CTkFrame(self, fg_color="transparent")
        toolbar.pack(fill="x", padx=20, pady=(0, 8))
        self.search_entry = ctk.CTkEntry(toolbar, placeholder_text="Search PIN or participant name", width=320)
        self.search_entry.pack(side="left")
        self.search_entry.bind("<KeyRelease>", lambda _event: self.refresh_students())
        self.level_var = tk.StringVar(value="Regional")
        ctk.CTkOptionMenu(toolbar, values=["Regional", "State"], variable=self.level_var, width=120).pack(side="left", padx=8)
        ctk.CTkButton(toolbar, text="Check Eligibility", command=self.check_eligibility, width=145).pack(side="left", padx=4)
        self.event_var = tk.StringVar(value="No events available")
        self.event_menu = ctk.CTkOptionMenu(toolbar, values=["No events available"], variable=self.event_var, width=230)
        self.event_menu.pack(side="left", padx=6)
        ctk.CTkButton(toolbar, text="Assign Selected Participant", command=self.assign_selected_participant, width=190).pack(side="left", padx=4)
        self.count_label = ctk.CTkLabel(toolbar, text="0 participants")
        self.count_label.pack(side="right")

        frame = ctk.CTkFrame(self)
        frame.pack(fill="both", expand=True, padx=20, pady=(0, 16))
        columns = ("pin", "name", "college", "gender", "dob", "branch", "mobile")
        self.table = ttk.Treeview(frame, columns=columns, show="headings")
        headings = {"pin": ("PIN", 150), "name": ("Participant", 220), "college": ("College", 260), "gender": ("Gender", 90), "dob": ("Date of birth", 120), "branch": ("Year / Branch", 130), "mobile": ("Mobile", 120)}
        for key, (label, width) in headings.items():
            self.table.heading(key, text=label)
            self.table.column(key, width=width, minwidth=70)
        scroll = ttk.Scrollbar(frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scroll.set)
        self.table.pack(side="left", fill="both", expand=True, padx=(8, 0), pady=8)
        scroll.pack(side="right", fill="y", padx=(0, 8), pady=8)
        self.table.bind("<<TreeviewSelect>>", self.on_student_selected)

    def _bool_value(self, value):
        return True if value == "Yes" else False if value == "No" else None

    def save_student(self):
        if self.selected_student_id is None:
            messagebox.showwarning("Select a participant", "Participant records are imported from college workbooks. Select an existing participant to edit.", parent=self)
            return
        try:
            payload = {
                "college_id": self.college_lookup[self.college_var.get()],
                "pin_number": self.pin_entry.get(),
                "participant_name": self.name_entry.get(),
                "gender": self.gender_var.get(),
                "date_of_birth": self.dob_entry.get(),
                "year_or_branch": self.branch_entry.get(),
                "mobile": self.mobile_entry.get(),
                "regular_student": self._bool_value(self.regular_var.get()),
                "industrial_training": self._bool_value(self.training_var.get()),
                "industrial_training_in_academic_schedule": self._bool_value(self.training_schedule_var.get()),
            }
            with get_connection() as connection:
                service = StudentService(connection)
                service.update_student(self.selected_student_id, payload)
                message = "Participant record updated."
            self.clear_form()
            self.refresh_students()
            messagebox.showinfo("Participant saved", message, parent=self)
        except ValueError as exc:
            messagebox.showerror("Validation error", str(exc), parent=self)
        except Exception as exc:
            messagebox.showerror("Database error", str(exc), parent=self)

    def on_student_selected(self, _event=None):
        selection = self.table.selection()
        if not selection:
            return
        student_id = int(selection[0])
        try:
            with get_connection() as connection:
                row = StudentRepository(connection).get(student_id)
            if row is None or not row["is_active"]:
                return
            self.selected_student_id = student_id
            self.college_var.set(next(
                (label for label, value in self.college_lookup.items() if value == row["college_id"]),
                self.college_var.get(),
            ))
            self.pin_entry.configure(state="normal")
            self.pin_entry.delete(0, "end")
            self.pin_entry.insert(0, row["pin_number"])
            self.pin_entry.configure(state="disabled")
            for entry, value in (
                (self.name_entry, row["participant_name"]),
                (self.dob_entry, row["date_of_birth"]),
                (self.branch_entry, row["year_or_branch"]),
                (self.mobile_entry, row["mobile"]),
            ):
                entry.delete(0, "end")
                entry.insert(0, value or "")
            self.gender_var.set(row["gender"] or "Male")
            self.regular_var.set("Unknown" if row["regular_student"] is None else "Yes" if row["regular_student"] else "No")
            self.training_var.set("Unknown" if row["industrial_training"] is None else "Yes" if row["industrial_training"] else "No")
            self.training_schedule_var.set("Unknown" if row["industrial_training_in_academic_schedule"] is None else "Yes" if row["industrial_training_in_academic_schedule"] else "No")
            self.save_button.configure(text="Update Participant", state="normal")
        except Exception as exc:
            messagebox.showerror("Participant load failed", str(exc), parent=self)

    def deactivate_selected(self):
        selection = self.table.selection()
        if not selection:
            messagebox.showwarning("Select a participant", "Select a participant row first.", parent=self)
            return
        if not messagebox.askyesno(
            "Confirm deactivation",
            "Deactivate this participant? Existing event assignment history will be retained.",
            parent=self,
        ):
            return
        try:
            with get_connection() as connection:
                StudentService(connection).deactivate_student(int(selection[0]))
            self.clear_form()
            self.refresh_students()
        except Exception as exc:
            messagebox.showerror("Participant deactivation failed", str(exc), parent=self)

    def clear_form(self):
        self.selected_student_id = None
        self.pin_entry.configure(state="normal")
        self.pin_entry.configure(state="disabled")
        self.save_button.configure(text="Select a Participant to Edit", state="disabled")
        for entry in (self.pin_entry, self.name_entry, self.dob_entry, self.branch_entry, self.mobile_entry):
            entry.delete(0, "end")

    def refresh_students(self):
        if not hasattr(self, "table"):
            return
        try:
            with get_connection() as connection:
                rows = StudentRepository(connection).list(search=self.search_entry.get())
            self.table.delete(*self.table.get_children())
            for row in rows:
                self.table.insert("", "end", iid=str(row["id"]), values=(
                    row["pin_number"], row["participant_name"], row["college_name"],
                    row["gender"] or "", row["date_of_birth"] or "",
                    row["year_or_branch"] or "", row["mobile"] or "",
                ))
            self.count_label.configure(text=f"{len(rows)} participants")
            with get_connection() as connection:
                events = EventService(connection).list_events()
            self.event_lookup = {f"{row['event_code']} · {row['event_name']}": row["id"] for row in events}
            options = list(self.event_lookup) or ["No events available"]
            self.event_menu.configure(values=options, state="normal" if self.event_lookup else "disabled")
            self.event_var.set(options[0])
        except Exception as exc:
            messagebox.showerror("Database error", str(exc), parent=self)

    def assign_selected_participant(self):
        selection = self.table.selection()
        if not selection:
            messagebox.showwarning("Select a participant", "Select an imported participant first.", parent=self)
            return
        event_id = self.event_lookup.get(self.event_var.get())
        if event_id is None:
            messagebox.showwarning("No events", "Create an event before assigning participants.", parent=self)
            return
        try:
            with get_connection() as connection:
                outcome = ParticipantAssignmentService(connection).assign(
                    student_id=int(selection[0]), event_id=event_id,
                    competition_level=self.level_var.get(),
                )
            messagebox.showinfo(
                "Participant assigned",
                f"Participant assigned to the event.\nChest number: {outcome['chest_number']}\nEligibility: {outcome['eligibility']['status']}",
                parent=self,
            )
        except ValueError as exc:
            messagebox.showerror("Assignment blocked", str(exc), parent=self)
        except Exception as exc:
            messagebox.showerror("Assignment failed", str(exc), parent=self)

    def check_eligibility(self):
        selection = self.table.selection()
        if not selection:
            messagebox.showwarning("Select a student", "Select a participant row first.", parent=self)
            return
        try:
            with get_connection() as connection:
                result = StudentService(connection).evaluate_eligibility(int(selection[0]), self.level_var.get())
            details = [f"Status: {result['status']}", "", *[f"PASS: {item}" for item in result["passed"]], *[f"ERROR: {item}" for item in result["errors"]], *[f"REVIEW: {item}" for item in result["reviews"]]]
            messagebox.showinfo("Eligibility result", "\n".join(details), parent=self)
        except Exception as exc:
            messagebox.showerror("Eligibility check failed", str(exc), parent=self)


class EventManagementWindow(ctk.CTkToplevel):
    def __init__(self, master):
        super().__init__(master)
        self.title("Event Management")
        self.geometry("900x650")
        self.minsize(760, 540)
        self._build()
        self.refresh_events()

    def _build(self):
        ctk.CTkLabel(self, text="Event Management", font=ctk.CTkFont(size=24, weight="bold")).pack(anchor="w", padx=20, pady=(18, 3))
        ctk.CTkLabel(self, text="Maintain the athletics and games event catalogue.").pack(anchor="w", padx=20, pady=(0, 12))
        form = ctk.CTkFrame(self)
        form.pack(fill="x", padx=20, pady=(0, 12))
        self.code_entry = ctk.CTkEntry(form, placeholder_text="Event code (e.g. 100m-m)")
        self.name_entry = ctk.CTkEntry(form, placeholder_text="Event name")
        self.code_entry.grid(row=0, column=0, padx=8, pady=12, sticky="ew")
        self.name_entry.grid(row=0, column=1, padx=8, pady=12, sticky="ew")
        self.sport_var = tk.StringVar(value="Athletics")
        self.type_var = tk.StringVar(value="Track")
        self.gender_var = tk.StringVar(value="Male")
        ctk.CTkOptionMenu(form, values=["Athletics", "Games"], variable=self.sport_var, command=self._sport_changed, width=130).grid(row=0, column=2, padx=8, pady=12)
        self.type_menu = ctk.CTkOptionMenu(form, values=["Track", "Field"], variable=self.type_var, width=110)
        self.type_menu.grid(row=0, column=3, padx=8, pady=12)
        ctk.CTkOptionMenu(form, values=["Male", "Female", "Mixed", "Open"], variable=self.gender_var, width=120).grid(row=0, column=4, padx=8, pady=12)
        for col in range(5):
            form.grid_columnconfigure(col, weight=1)
        ctk.CTkButton(form, text="Add Event", command=self.save_event).grid(row=1, column=0, padx=8, pady=(0, 12), sticky="w")

        frame = ctk.CTkFrame(self)
        frame.pack(fill="both", expand=True, padx=20, pady=(0, 16))
        columns = ("code", "name", "sport", "type", "gender")
        self.table = ttk.Treeview(frame, columns=columns, show="headings")
        for key, label, width in (("code", "Code", 150), ("name", "Event", 300), ("sport", "Sport type", 120), ("type", "Track / Field", 120), ("gender", "Category", 120)):
            self.table.heading(key, text=label)
            self.table.column(key, width=width, minwidth=70)
        scroll = ttk.Scrollbar(frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scroll.set)
        self.table.pack(side="left", fill="both", expand=True, padx=(8, 0), pady=8)
        scroll.pack(side="right", fill="y", padx=(0, 8), pady=8)

    def _sport_changed(self, value):
        if value == "Games":
            self.type_var.set("Track")
            self.type_menu.configure(state="disabled")
        else:
            self.type_menu.configure(state="normal")

    def save_event(self):
        try:
            payload = {
                "event_code": self.code_entry.get(),
                "event_name": self.name_entry.get(),
                "sport_type": self.sport_var.get(),
                "event_type": self.type_var.get() if self.sport_var.get() == "Athletics" else None,
                "gender_category": self.gender_var.get(),
            }
            with get_connection() as connection:
                EventService(connection).create_event(payload)
            self.code_entry.delete(0, "end")
            self.name_entry.delete(0, "end")
            self.refresh_events()
            messagebox.showinfo("Event saved", "Event created successfully.", parent=self)
        except ValueError as exc:
            messagebox.showerror("Validation error", str(exc), parent=self)
        except Exception as exc:
            messagebox.showerror("Database error", str(exc), parent=self)

    def refresh_events(self):
        if not hasattr(self, "table"):
            return
        try:
            with get_connection() as connection:
                rows = EventService(connection).list_events()
            self.table.delete(*self.table.get_children())
            for row in rows:
                self.table.insert("", "end", iid=str(row["id"]), values=(
                    row["event_code"], row["event_name"], row["sport_type"],
                    row["event_type"] or "—", row["gender_category"] or "—",
                ))
        except Exception as exc:
            messagebox.showerror("Database error", str(exc), parent=self)



class ImportHistoryWindow(ctk.CTkToplevel):
    """Read-only overview of completed participant workbook import batches."""

    def __init__(self, master):
        super().__init__(master)
        self.title("Participant Import History")
        self.geometry("1120x620")
        self.minsize(900, 500)
        self.colleges = CollegeService().list_colleges()
        self.college_options = {"All colleges": None}
        self.college_options.update({
            f"{row['college_code']} · {row['name']}": row["id"]
            for row in self.colleges
        })
        self._build()
        self.refresh_batches()

    def _build(self):
        ctk.CTkLabel(
            self, text="Participant Import History",
            font=ctk.CTkFont(size=24, weight="bold"),
        ).pack(anchor="w", padx=20, pady=(18, 4))
        ctk.CTkLabel(
            self, text="Audit overview for participant workbook imports. Counts are stored per worksheet batch.",
        ).pack(anchor="w", padx=20, pady=(0, 12))
        toolbar = ctk.CTkFrame(self, fg_color="transparent")
        toolbar.pack(fill="x", padx=20, pady=(0, 10))
        self.college_var = tk.StringVar(value="All colleges")
        ctk.CTkOptionMenu(
            toolbar, values=list(self.college_options), variable=self.college_var,
            command=lambda _value: self.refresh_batches(), width=340,
        ).pack(side="left")
        self.search_entry = ctk.CTkEntry(toolbar, placeholder_text="Search file or worksheet", width=300)
        self.search_entry.pack(side="left", padx=8)
        self.search_entry.bind("<KeyRelease>", lambda _event: self.refresh_batches())
        ctk.CTkButton(toolbar, text="Refresh", command=self.refresh_batches, width=90).pack(side="left")
        self.count_label = ctk.CTkLabel(toolbar, text="0 batches")
        self.count_label.pack(side="right")

        frame = ctk.CTkFrame(self)
        frame.pack(fill="both", expand=True, padx=20, pady=(0, 18))
        columns = ("date", "college", "file", "sheet", "status", "total", "inserted", "duplicates", "invalid")
        self.table = ttk.Treeview(frame, columns=columns, show="headings")
        headings = {
            "date": ("Created", 145), "college": ("College", 210),
            "file": ("Source file", 190), "sheet": ("Worksheet", 130),
            "status": ("Status", 145), "total": ("Rows", 65),
            "inserted": ("Inserted", 75), "duplicates": ("Duplicates", 85),
            "invalid": ("Invalid", 70),
        }
        for key, (label, width) in headings.items():
            self.table.heading(key, text=label)
            self.table.column(key, width=width, minwidth=55, anchor="w")
        scroll = ttk.Scrollbar(frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scroll.set)
        self.table.pack(side="left", fill="both", expand=True, padx=(8, 0), pady=8)
        scroll.pack(side="right", fill="y", padx=(0, 8), pady=8)

    def refresh_batches(self):
        selected_college = self.college_options.get(self.college_var.get())
        query = self.search_entry.get().strip().casefold()
        try:
            with get_connection() as connection:
                rows = ParticipantImportService(connection).list_batches(selected_college)
            self.table.delete(*self.table.get_children())
            shown = 0
            for row in rows:
                if query and query not in row["source_file"].casefold() and query not in row["source_sheet"].casefold():
                    continue
                self.table.insert("", "end", iid=row["id"], values=(
                    row["created_at"], f'{row["college_code"]} · {row["college_name"]}',
                    row["source_file"], row["source_sheet"], row["status"],
                    row["total_rows"], row["inserted_rows"], row["duplicate_rows"],
                    row["invalid_rows"],
                ))
                shown += 1
            self.count_label.configure(text=f"{shown} batches")
        except Exception as exc:
            messagebox.showerror("Import history failed", str(exc), parent=self)


class ParticipantAssignmentWindow(ctk.CTkToplevel):
    """Operator view of current participant-to-event assignments."""

    def __init__(self, master):
        super().__init__(master)
        self.title("Participant Event Assignments")
        self.geometry("1240x680")
        self.minsize(980, 540)
        self.colleges = CollegeService().list_colleges()
        with get_connection() as connection:
            self.events = EventService(connection).list_events()
        self.college_options = {"All colleges": None}
        self.college_options.update({f'{row["college_code"]} · {row["name"]}': row["id"] for row in self.colleges})
        self.event_options = {"All events": None}
        self.event_options.update({f'{row["event_code"]} · {row["event_name"]}': row["id"] for row in self.events})
        self._build()
        self.refresh_assignments()

    def _build(self):
        ctk.CTkLabel(self, text="Participant Event Assignments", font=ctk.CTkFont(size=24, weight="bold")).pack(anchor="w", padx=20, pady=(18, 4))
        ctk.CTkLabel(self, text="Assignments are created and maintained by the IPSGM operator from college-submitted participant data.").pack(anchor="w", padx=20, pady=(0, 12))
        toolbar = ctk.CTkFrame(self, fg_color="transparent")
        toolbar.pack(fill="x", padx=20, pady=(0, 10))
        self.college_var = tk.StringVar(value="All colleges")
        self.event_var = tk.StringVar(value="All events")
        self.level_var = tk.StringVar(value="All levels")
        ctk.CTkOptionMenu(toolbar, values=list(self.college_options), variable=self.college_var, command=lambda _v: self.refresh_assignments(), width=245).pack(side="left", padx=(0, 6))
        ctk.CTkOptionMenu(toolbar, values=list(self.event_options), variable=self.event_var, command=lambda _v: self.refresh_assignments(), width=225).pack(side="left", padx=6)
        ctk.CTkOptionMenu(toolbar, values=["All levels", "Regional", "State"], variable=self.level_var, command=lambda _v: self.refresh_assignments(), width=125).pack(side="left", padx=6)
        self.search_entry = ctk.CTkEntry(toolbar, placeholder_text="Search PIN, name or chest number", width=230)
        self.search_entry.pack(side="left", padx=6)
        self.search_entry.bind("<KeyRelease>", lambda _event: self.refresh_assignments())
        ctk.CTkButton(toolbar, text="Refresh", command=self.refresh_assignments, width=85).pack(side="left", padx=6)
        ctk.CTkButton(toolbar, text="Unassign Selected", command=self.unassign_selected, fg_color="#A33B3B", width=140).pack(side="left", padx=6)
        self.count_label = ctk.CTkLabel(toolbar, text="0 assignments")
        self.count_label.pack(side="right")

        frame = ctk.CTkFrame(self)
        frame.pack(fill="both", expand=True, padx=20, pady=(0, 18))
        columns = ("chest", "pin", "participant", "college", "event", "level", "assigned")
        self.table = ttk.Treeview(frame, columns=columns, show="headings")
        headings = {
            "chest": ("Chest number", 145), "pin": ("PIN", 140),
            "participant": ("Participant", 190), "college": ("College", 220),
            "event": ("Event", 190), "level": ("Level", 90), "assigned": ("Assigned at", 145),
        }
        for key, (label, width) in headings.items():
            self.table.heading(key, text=label)
            self.table.column(key, width=width, minwidth=70, anchor="w")
        scroll = ttk.Scrollbar(frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scroll.set)
        self.table.pack(side="left", fill="both", expand=True, padx=(8, 0), pady=8)
        scroll.pack(side="right", fill="y", padx=(0, 8), pady=8)

    def refresh_assignments(self):
        college_id = self.college_options.get(self.college_var.get())
        event_id = self.event_options.get(self.event_var.get())
        level = None if self.level_var.get() == "All levels" else self.level_var.get()
        try:
            with get_connection() as connection:
                rows = ParticipantAssignmentService(connection).list_assignments(
                    college_id=college_id, event_id=event_id,
                    competition_level=level, search=self.search_entry.get(),
                )
            self.table.delete(*self.table.get_children())
            for row in rows:
                self.table.insert("", "end", iid=str(row["id"]), values=(
                    row["chest_number"] or "", row["pin_number"], row["participant_name"],
                    f'{row["college_code"]} · {row["college_name"]}',
                    f'{row["event_code"]} · {row["event_name"]}',
                    row["competition_level"].title(), row["assigned_at"],
                ))
            self.count_label.configure(text=f"{len(rows)} assignments")
        except Exception as exc:
            messagebox.showerror("Assignment list failed", str(exc), parent=self)

    def unassign_selected(self):
        selection = self.table.selection()
        if not selection:
            messagebox.showwarning("Select an assignment", "Select an assignment row first.", parent=self)
            return
        if not messagebox.askyesno("Confirm unassignment", "Remove this participant from the event? Assignment history and chest number will be retained.", parent=self):
            return
        try:
            with get_connection() as connection:
                ParticipantAssignmentService(connection).unassign(int(selection[0]))
            self.refresh_assignments()
        except Exception as exc:
            messagebox.showerror("Unassignment failed", str(exc), parent=self)
