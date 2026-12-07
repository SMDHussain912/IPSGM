from __future__ import annotations

import tkinter as tk
from tkinter import messagebox, ttk

try:
    import customtkinter as ctk
except ImportError:
    ctk = None

from ipsgm.services.college_service import CollegeService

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
