"""Goal definitions and the remediation catalogue.

This is the content layer of the resolution workflow: what a farmer can be
trying to achieve, what each goal requires regardless of findings, and what to
do about each kind of finding the engine can raise.

It is deliberately data, not logic. Every step names the office that handles it,
the documents to take there, and what the farmer gets back. The planner in
``planner.py`` selects from this catalogue; it does not invent steps.

**This is general procedural guidance, not legal advice.** Karnataka land
procedure varies by district and by the facts of a holding, and some of these
steps genuinely need a lawyer. Steps that do are marked ``needs_professional``,
and every plan carries a disclaimer saying so.
"""

from typing import Any, Dict, List

# ---------------------------------------------------------------------------
# Goals
# ---------------------------------------------------------------------------

GOALS: Dict[str, Dict[str, Any]] = {
    "SELL": {
        "code": "SELL",
        "label": "Sell this land",
        "label_kn": "ಈ ಜಮೀನು ಮಾರಾಟ ಮಾಡಬೇಕು",
        "description": (
            "Prepare the holding for a registered sale, so a buyer's advocate "
            "finds the title and revenue records consistent."
        ),
        # Findings that stop a sale from completing, as against ones a buyer
        # will question but which do not themselves block registration.
        "blocking_rules": ["R12G", "R1", "R3", "R6", "R8", "R10", "R11", "R15"],
        "advisory_rules": ["R2", "R4", "R5", "R7", "R9", "R12", "R13", "R14"],
        "required_documents": [
            "RTC (Form 16) issued within the last 3 months",
            "Encumbrance Certificate (Form 15/16) covering at least 13 years",
            "Mutation register extract for the current holder",
            "Land tax paid receipts for the current year",
            "Aadhaar and PAN of every recorded holder",
            "Survey sketch (Tippani / Akarband)",
        ],
    },
    "INHERIT": {
        "code": "INHERIT",
        "label": "Transfer land after a death in the family",
        "label_kn": "ಕುಟುಂಬದಲ್ಲಿ ಮರಣದ ನಂತರ ಜಮೀನು ವರ್ಗಾವಣೆ",
        "description": (
            "Record succession in the revenue records so the surviving heirs "
            "appear as the holders."
        ),
        "blocking_rules": ["R1", "R3", "R6", "R9", "R13", "R15"],
        "advisory_rules": ["R12G", "R2", "R4", "R5", "R7", "R8", "R10", "R11", "R12", "R14"],
        "required_documents": [
            "Death certificate of the deceased holder",
            "Family genealogy certificate (Vamsha Vruksha) from Nadakacheri",
            "Aadhaar of every surviving heir",
            "Current RTC showing the deceased as holder",
            "Partition deed or consent of all heirs, where the holding is divided",
        ],
    },
    "LOAN": {
        "code": "LOAN",
        "label": "Use this land as collateral for a loan",
        "label_kn": "ಸಾಲಕ್ಕೆ ಈ ಜಮೀನನ್ನು ಭದ್ರತೆಯಾಗಿ ಬಳಸಬೇಕು",
        "description": (
            "Prepare the collateral file a bank or NBFC will ask for before "
            "sanctioning an agricultural loan."
        ),
        # A lender's own charge is the one thing it will not overlook.
        "blocking_rules": ["R12G", "R1", "R3", "R6", "R8", "R10", "R11", "R15"],
        "advisory_rules": ["R2", "R4", "R5", "R7", "R9", "R12", "R13", "R14"],
        "required_documents": [
            "RTC (Form 16) issued within the last 3 months",
            "Encumbrance Certificate covering at least 13 years",
            "Mutation register extract for the current holder",
            "Land tax paid receipts for the current year",
            "Survey sketch (Tippani)",
            "Aadhaar and PAN of every recorded holder",
            "Crop or cultivation details for the current season",
        ],
    },
    "VERIFY_PURCHASE": {
        "code": "VERIFY_PURCHASE",
        "label": "Check land I am thinking of buying",
        "label_kn": "ನಾನು ಖರೀದಿಸಲು ಯೋಚಿಸುತ್ತಿರುವ ಜಮೀನನ್ನು ಪರಿಶೀಲಿಸಬೇಕು",
        "description": (
            "Screen a holding before paying an advance, so problems surface "
            "before money changes hands rather than after."
        ),
        "blocking_rules": ["R12G", "R1", "R3", "R6", "R8", "R10", "R11", "R12", "R15"],
        "advisory_rules": ["R2", "R4", "R5", "R7", "R9", "R13", "R14"],
        "required_documents": [
            "RTC (Form 16) for the last 15 years",
            "Encumbrance Certificate covering at least 13 years",
            "All mutation register extracts in the chain of title",
            "Survey sketch and boundary confirmation",
            "Tenure or conversion order, where the land was granted",
        ],
    },
    "SUBDIVIDE": {
        "code": "SUBDIVIDE",
        "label": "Divide this land between family members",
        "label_kn": "ಕುಟುಂಬದ ಸದಸ್ಯರ ನಡುವೆ ಜಮೀನು ಹಂಚಿಕೆ",
        "description": (
            "Record a partition so each share has its own survey number and "
            "its own revenue record."
        ),
        "blocking_rules": ["R12G", "R1", "R3", "R6", "R11", "R13", "R15"],
        "advisory_rules": ["R2", "R4", "R5", "R7", "R8", "R9", "R10", "R12", "R14"],
        "required_documents": [
            "Current RTC for the parent survey number",
            "Survey sketch (Akarband / Hissa Tippani)",
            "Consent of every co-owner, or a registered partition deed",
            "Aadhaar of every party to the partition",
            "Family genealogy certificate, where the partition follows a succession",
        ],
    },
}


def goal_codes() -> List[str]:
    return list(GOALS.keys())


# ---------------------------------------------------------------------------
# Remediation templates, keyed by the rule that raised the finding
# ---------------------------------------------------------------------------
# Each template produces one step. ``needs_professional`` marks work that
# should not be attempted from a checklist alone.

REMEDIATION: Dict[str, Dict[str, Any]] = {
    "R1": {
        "title": "Record the succession of the deceased holder",
        "title_kn": "ಮೃತ ಖಾತೆದಾರರ ವಾರಸುದಾರಿಕೆ ದಾಖಲಿಸಿ",
        "office": "Nadakacheri / Taluk office (Tahsildar)",
        "what_to_do": (
            "Apply for an inheritance mutation (Pauti Khata) so the revenue "
            "record shows the surviving heirs instead of the deceased holder."
        ),
        "documents_to_take": [
            "Death certificate of the deceased holder",
            "Family genealogy certificate (Vamsha Vruksha)",
            "Current RTC showing the deceased as holder",
            "Aadhaar of every surviving heir",
            "Consent of all heirs, or a registered partition deed",
        ],
        "what_you_receive": "A mutation register extract naming the heirs as holders",
        "typical_duration": "30 to 90 days",
        "needs_professional": False,
        "fee_note": "Nominal application fee; no stamp duty for a succession entry",
    },
    "R2": {
        "title": "Reconcile the differing extents",
        "title_kn": "ವಿಸ್ತೀರ್ಣದ ವ್ಯತ್ಯಾಸವನ್ನು ಸರಿಪಡಿಸಿ",
        "office": "Mojini / licensed surveyor, then the Taluk office",
        "what_to_do": (
            "Request a measurement (11E sketch or Tatkal Phodi) and compare it "
            "against the Akarband, then apply to correct whichever record is wrong."
        ),
        "documents_to_take": [
            "All documents stating an extent for this survey number",
            "Current RTC",
            "Existing survey sketch (Tippani)",
        ],
        "what_you_receive": "A measured sketch and, where needed, a corrected extent entry",
        "typical_duration": "45 to 120 days",
        "needs_professional": False,
        "fee_note": "Survey fee payable to Mojini; varies with extent",
    },
    "R3": {
        "title": "Obtain the missing mutation extract",
        "title_kn": "ಕಾಣೆಯಾದ ಮ್ಯುಟೇಶನ್ ಪ್ರತಿ ಪಡೆಯಿರಿ",
        "office": "Bhoomi kiosk or Taluk office",
        "what_to_do": (
            "Obtain the mutation register extract for the transfer, or apply for "
            "the mutation if it was never recorded."
        ),
        "documents_to_take": [
            "The registered deed for the transfer",
            "Current RTC",
            "Aadhaar of the applicant",
        ],
        "what_you_receive": "A certified mutation register (MR) extract",
        "typical_duration": "15 to 60 days",
        "needs_professional": False,
        "fee_note": "Kiosk fee per copy",
    },
    "R4": {
        "title": "Confirm which survey number applies",
        "title_kn": "ಯಾವ ಸರ್ವೆ ನಂಬರ್ ಅನ್ವಯಿಸುತ್ತದೆ ಎಂದು ಖಚಿತಪಡಿಸಿ",
        "office": "Taluk office (village records) / Mojini",
        "what_to_do": (
            "Check the village Akarband and any phodi or renumbering order to "
            "establish whether the differing numbers describe the same land."
        ),
        "documents_to_take": [
            "Every document citing a survey number for this holding",
            "Current RTC",
        ],
        "what_you_receive": "Confirmation of the operative survey number, with the renumbering order if any",
        "typical_duration": "15 to 45 days",
        "needs_professional": False,
        "fee_note": "Copy fees only",
    },
    "R5": {
        "title": "Obtain the missing supporting document",
        "title_kn": "ಕಾಣೆಯಾದ ಪೂರಕ ದಾಖಲೆ ಪಡೆಯಿರಿ",
        "office": "Kaveri Online (Sub-Registrar) or the lender's branch",
        "what_to_do": (
            "Obtain an Encumbrance Certificate covering the period in question, "
            "and a bank no-objection certificate or discharge deed if a loan was repaid."
        ),
        "documents_to_take": [
            "Survey number and village details",
            "Loan account number, where a bank charge is involved",
            "Aadhaar of the applicant",
        ],
        "what_you_receive": "Form 15 or Form 16 Encumbrance Certificate, and a bank NOC where applicable",
        "typical_duration": "7 to 30 days",
        "needs_professional": False,
        "fee_note": "EC fee by number of years searched",
    },
    "R6": {
        "title": "Get a legal opinion on the conflicting conveyances",
        "title_kn": "ಪರಸ್ಪರ ವಿರುದ್ಧ ಕ್ರಯಪತ್ರಗಳ ಬಗ್ಗೆ ಕಾನೂನು ಅಭಿಪ್ರಾಯ ಪಡೆಯಿರಿ",
        "office": "An advocate practising in land matters, with the Sub-Registrar for certified copies",
        "what_to_do": (
            "Obtain certified copies of both instruments and an Encumbrance "
            "Certificate covering both dates, and have an advocate advise which "
            "conveyance prevails. Which of two competing sales is operative is a "
            "legal question and should not be settled from a checklist."
        ),
        "documents_to_take": [
            "Certified copies of both deeds",
            "Encumbrance Certificate covering both execution dates",
            "Current RTC and all mutation extracts",
        ],
        "what_you_receive": "A written legal opinion on the competing claims",
        "typical_duration": "Depends entirely on the facts and on whether anyone is in possession",
        "needs_professional": True,
        "fee_note": "Advocate's fee; varies",
    },
    "R7": {
        "title": "Correct the inconsistent dates on the records",
        "title_kn": "ದಾಖಲೆಗಳಲ್ಲಿನ ದಿನಾಂಕ ವ್ಯತ್ಯಾಸ ಸರಿಪಡಿಸಿ",
        "office": "Taluk office, or the Sub-Registrar for a registered instrument",
        "what_to_do": (
            "Check the dates against the original records. Where a record is "
            "genuinely wrong, apply for rectification of the entry."
        ),
        "documents_to_take": [
            "The documents whose dates disagree",
            "Current RTC",
        ],
        "what_you_receive": "A corrected entry, or confirmation that the sequence is correct as recorded",
        "typical_duration": "15 to 60 days",
        "needs_professional": False,
        "fee_note": "Application fee only",
    },
    "R8": {
        "title": "Get the mortgage formally released",
        "title_kn": "ಅಡಮಾನವನ್ನು ಅಧಿಕೃತವಾಗಿ ಬಿಡುಗಡೆ ಮಾಡಿಸಿ",
        "office": "The lender's branch, then the Sub-Registrar",
        "what_to_do": (
            "If the loan is repaid, obtain a no-objection certificate and a "
            "registered release deed from the lender, and have the charge removed "
            "from the RTC. If it is outstanding, the lender must consent to any transfer."
        ),
        "documents_to_take": [
            "Loan account statement showing closure",
            "The original mortgage deed",
            "Current RTC showing the charge entry",
            "Aadhaar of the borrower",
        ],
        "what_you_receive": "A bank NOC, a registered release deed, and an RTC with the charge removed",
        "typical_duration": "30 to 90 days",
        "needs_professional": False,
        "fee_note": "Registration charges on the release deed",
    },
    "R9": {
        "title": "Establish the identity of the recorded holder",
        "title_kn": "ದಾಖಲಾದ ಖಾತೆದಾರರ ಗುರುತನ್ನು ಸ್ಥಾಪಿಸಿ",
        "office": "Nadakacheri",
        "what_to_do": (
            "Obtain a family genealogy certificate and confirm whether the person "
            "on the revenue record is the same person named in the other documents."
        ),
        "documents_to_take": [
            "Death certificate, where one is involved",
            "Current RTC",
            "Aadhaar or other identity documents of the family",
        ],
        "what_you_receive": "A genealogy certificate establishing the family line",
        "typical_duration": "15 to 45 days",
        "needs_professional": False,
        "fee_note": "Nominal certificate fee",
    },
    "R10": {
        "title": "Establish whether any litigation is pending",
        "title_kn": "ಯಾವುದೇ ದಾವೆ ಬಾಕಿ ಇದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿ",
        "office": "e-Courts services portal, and the court concerned for certified copies",
        "what_to_do": (
            "Search the e-Courts portal by survey number and by the names of the "
            "recorded holders, obtain a certified copy of any order referred to in "
            "the records, and have an advocate confirm whether it is still in force. "
            "A subsisting stay can prevent registration outright."
        ),
        "documents_to_take": [
            "The record entry referring to the proceeding",
            "Names of all recorded holders",
            "Survey number and village details",
        ],
        "what_you_receive": "The case status and a certified copy of any order",
        "typical_duration": "7 to 30 days to establish status",
        "needs_professional": True,
        "fee_note": "Court copy fees; advocate's fee for the opinion",
    },
    "R11": {
        "title": "Confirm the tenure and any restriction on transfer",
        "title_kn": "ಭೂ ಹಿಡುವಳಿ ಸ್ವರೂಪ ಮತ್ತು ವರ್ಗಾವಣೆ ನಿರ್ಬಂಧ ಖಚಿತಪಡಿಸಿ",
        "office": "Tahsildar, and the Deputy Commissioner where permission is required",
        "what_to_do": (
            "Obtain the grant or conversion order and confirm the tenure "
            "classification, together with any prior permission needed before a "
            "transfer. Grant, PTCL and 79A/79B restrictions can make a transfer "
            "void rather than merely irregular, so take advice before relying on one."
        ),
        "documents_to_take": [
            "The record entry referring to the restriction",
            "Current RTC",
            "Any grant, Darkhast or conversion order held",
        ],
        "what_you_receive": "The tenure classification in writing, with any permission or conversion order",
        "typical_duration": "30 to 180 days, depending on whether permission is needed",
        "needs_professional": True,
        "fee_note": "Conversion or permission fees vary with tenure and use",
    },
    "R12": {
        "title": "Get the boundaries measured and confirmed",
        "title_kn": "ಗಡಿಗಳನ್ನು ಅಳತೆ ಮಾಡಿಸಿ ಖಚಿತಪಡಿಸಿ",
        "office": "Mojini / licensed surveyor",
        "what_to_do": (
            "Request a current sketch and have a licensed surveyor confirm the "
            "boundaries on the ground against the Hissa Tippani."
        ),
        "documents_to_take": [
            "All sketches held for this survey number",
            "Current RTC",
        ],
        "what_you_receive": "A current measured sketch with boundaries marked",
        "typical_duration": "45 to 120 days",
        "needs_professional": False,
        "fee_note": "Survey fee payable to Mojini",
    },
    "R13": {
        "title": "Reconcile the partition share arithmetic",
        "title_kn": "ಪಾಲು ಹಂಚಿಕೆಯ ಲೆಕ್ಕ ಸರಿಪಡಿಸಿ",
        "office": "An advocate for a rectification deed, then the Taluk office",
        "what_to_do": (
            "Reconcile the share schedules against the Akarband extent. Where an "
            "allotment was mis-stated, a registered rectification deed signed by "
            "all parties is usually required."
        ),
        "documents_to_take": [
            "Every partition deed for this holding",
            "Current RTC",
            "Akarband or survey sketch",
        ],
        "what_you_receive": "A rectification deed and corrected mutation entries",
        "typical_duration": "60 to 180 days",
        "needs_professional": True,
        "fee_note": "Stamp duty and registration charges on the rectification deed",
    },
    "R14": {
        "title": "Complete the chain of title for the untraced holder",
        "title_kn": "ಪತ್ತೆಯಾಗದ ಖಾತೆದಾರರ ಹಕ್ಕು ಸರಪಳಿ ಪೂರ್ಣಗೊಳಿಸಿ",
        "office": "Bhoomi kiosk or Sub-Registrar",
        "what_to_do": (
            "Obtain the mutation extract naming this holder and the instrument it "
            "refers to, so the chain of title is complete and documented."
        ),
        "documents_to_take": [
            "Current RTC naming the holder",
            "Survey number and village details",
        ],
        "what_you_receive": "The mutation extract and the underlying instrument",
        "typical_duration": "15 to 60 days",
        "needs_professional": False,
        "fee_note": "Copy fees only",
    },
    "R15": {
        "title": "Resolve the conflicting transaction records",
        "title_kn": "ವಿರುದ್ಧವಾದ ವ್ಯವಹಾರ ದಾಖಲೆಗಳನ್ನು ಪರಿಹರಿಸಿ",
        "office": "Sub-Registrar, and the Taluk office for extent corrections",
        "what_to_do": (
            "Obtain certified copies against the registration number to establish "
            "which instrument it belongs to, and reconcile any extent that exceeds "
            "the recorded parcel with the Akarband."
        ),
        "documents_to_take": [
            "Both documents carrying the registration number",
            "Current RTC",
            "The mutation extract concerned",
        ],
        "what_you_receive": "Certified copies establishing the correct record, and corrected entries",
        "typical_duration": "30 to 90 days",
        "needs_professional": True,
        "fee_note": "Certified copy fees; advocate's fee where instruments conflict",
    },
}


REMEDIATION["R12G"] = {
    "title": "Get the overlapping boundary measured on the ground",
    "title_kn": "ಅತಿಕ್ರಮಿಸುವ ಗಡಿಯನ್ನು ಸ್ಥಳದಲ್ಲಿ ಅಳತೆ ಮಾಡಿಸಿ",
    "office": "Mojini / licensed surveyor, then the Taluk office",
    "what_to_do": (
        "Request a measurement for both parcels and have a licensed surveyor establish the "
        "boundary on the ground against the Hissa Tippani. Where the overlap is confirmed, "
        "apply to correct whichever record is wrong."
    ),
    "documents_to_take": [
        "Current RTC for both survey numbers",
        "All survey sketches held for both parcels",
        "The cadastral map or GeoJSON showing the overlap",
    ],
    "what_you_receive": "A measured sketch for both parcels with the boundary established",
    "typical_duration": "45 to 120 days",
    "needs_professional": True,
    "fee_note": "Survey fee per parcel, payable to Mojini",
}

# A step for a document the goal needs that the case does not have.
MISSING_DOCUMENT_STEP: Dict[str, Any] = {
    "title": "Collect the documents this goal requires",
    "title_kn": "ಈ ಉದ್ದೇಶಕ್ಕೆ ಬೇಕಾದ ದಾಖಲೆಗಳನ್ನು ಸಂಗ್ರಹಿಸಿ",
    "office": "Bhoomi kiosk, Nadakacheri and Kaveri Online, depending on the document",
    "what_to_do": (
        "Obtain the documents listed below and upload them, so the checks can run "
        "against a complete file rather than a partial one."
    ),
    "what_you_receive": "A complete document set for this goal",
    "typical_duration": "7 to 45 days",
    "needs_professional": False,
    "fee_note": "Kiosk and certificate fees per document",
}

PLAN_DISCLAIMER = (
    "This plan is general procedural guidance generated from the uploaded "
    "documents. It is not legal advice and not a certification of title. "
    "Karnataka land procedure varies by district and by the facts of a holding; "
    "steps marked as needing a professional should be taken to an advocate or a "
    "licensed surveyor rather than followed from this checklist alone."
)
