"""Honest provider inventory. No invented government APIs or credentials."""
PROVIDERS = {name: {"state":"manual_document_upload", "live_authorized":False,
                    "reason":"No authorized live provider configured; use documents obtained lawfully by the holder"}
             for name in ("Bhoomi", "Kaveri", "Mojini", "Nadakacheri", "eCourts", "DigiLocker", "ULPIN")}


def provider_status():
    return {k:dict(v) for k,v in PROVIDERS.items()}
