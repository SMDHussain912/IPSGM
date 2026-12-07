import tkinter as tk
try:
    import customtkinter as ctk
except ImportError:
    ctk = None


class IPSGMApplication(ctk.CTk if ctk else tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("IPSGM Management")
        self.geometry("1100x700")
        self.minsize(900, 600)
        if ctk:
            ctk.set_appearance_mode("System")
            ctk.set_default_color_theme("blue")
            self._build_ctk()
        else:
            tk.Label(self, text="IPSGM MANAGEMENT", font=("Arial", 22, "bold")).pack(pady=30)
            tk.Label(self, text="Install dependencies with: pip install -r requirements.txt").pack()
            tk.Button(self, text="Exit", command=self.destroy).pack(pady=20)

    def _build_ctk(self):
        header = ctk.CTkFrame(self, corner_radius=0)
        header.pack(fill="x")
        ctk.CTkLabel(header, text="IPSGM MANAGEMENT", font=ctk.CTkFont(size=24, weight="bold")).pack(side="left", padx=24, pady=20)
        ctk.CTkLabel(header, text="Offline Desktop Edition").pack(side="right", padx=24)
        body = ctk.CTkFrame(self, fg_color="transparent")
        body.pack(fill="both", expand=True, padx=24, pady=24)
        ctk.CTkLabel(body, text="Welcome to IPSGM", font=ctk.CTkFont(size=28, weight="bold")).pack(anchor="w", pady=(20, 8))
        ctk.CTkLabel(body, text="Local SQLite database initialized. College management is next.").pack(anchor="w")
