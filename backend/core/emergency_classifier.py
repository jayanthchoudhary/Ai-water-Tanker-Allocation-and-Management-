import re
from typing import Optional, Dict, Any, List

# ─────────────────────────────────────────────────────────────────────────────
# AI Water Tanker Emergency Classification Engine
# Multi-Factor Rule & NLP Detection Engine:
# 1. Purpose / Facility Type
# 2. Textual Keywords (Address & Notes)
# 3. Water Scarcity / High-Risk Geographic Zones
# ─────────────────────────────────────────────────────────────────────────────

CRITICAL_PURPOSES = {
    "hospital": "Critical Healthcare Facility (Hospital)",
    "medical": "Medical Clinic / Health Center",
    "clinic": "Medical Clinic",
    "healthcare": "Healthcare Facility",
    "dialysis": "Dialysis & Life Support Unit",
    "fire": "Fire Fighting / Emergency Service",
    "emergency": "Emergency Relief Operation",
    "disaster": "Disaster Response Site",
    "ambulance": "Ambulance / Trauma Center",
}

# High-severity keywords that instantly indicate life/safety emergency
PRIMARY_EMERGENCY_KEYWORDS = [
    r"\bicu\b",
    r"\bdialysis\b",
    r"\bfire\b",
    r"\blife[- ]?support\b",
    r"\boperation[- ]?theatre\b",
    r"\bsurgery\b",
    r"\bpatient[s]?\b",
    r"\bno[- ]?drinking[- ]?water\b",
    r"\bdrinking[- ]?water[- ]?crisis\b",
    r"\bpipeline[- ]?burst\b",
    r"\bwater[- ]?contamination\b",
    r"\btoxic\b",
    r"\bpoisoning\b",
    r"\bambulance\b",
    r"\bmaternity\b",
    r"\bemergency\b",
    r"\bcritical\b",
    r"\bzero[- ]?water\b",
    r"\bhospital\b",
]

# Secondary urgency keywords (elevate priority and combine with scarcity zones)
SECONDARY_URGENCY_KEYWORDS = [
    r"\burgent\b",
    r"\bimmediate\b",
    r"\basap\b",
    r"\bsevere[- ]?shortage\b",
    r"\bacute[- ]?shortage\b",
    r"\bdrought\b",
    r"\bdry[- ]?tank\b",
    r"\bempty[- ]?tank\b",
    r"\brationing\b",
    r"\belderly\b",
    r"\borphanage\b",
    r"\bschool\b",
]

# Known acute water scarcity / drought-alert zones (Chennai & Region)
ACUTE_SCARCITY_ZONES = [
    "velachery",
    "sholinganallur",
    "porur",
    "triplicane",
    "perungudi",
    "omr",
    "navalur",
    "pallavaram",
    "chromepet",
    "semmancheri",
    "perumbakkam",
    "sector 1-30",
    "delhi - south",
]


def classify_order_emergency(
    purpose: str,
    address: str = "",
    notes: Optional[str] = "",
    area: Optional[str] = "",
    requested_priority: Optional[str] = "normal",
) -> Dict[str, Any]:
    """
    Evaluates order details to determine if an order qualifies as an Emergency.
    Returns:
        {
            "is_emergency": bool,
            "priority": str ('critical' | 'high' | 'normal' | 'low'),
            "reasons": List[str],
            "reason_summary": str,
            "confidence_score": float,
        }
    """
    purpose_clean = (purpose or "").strip().lower()
    address_clean = (address or "").strip().lower()
    notes_clean = (notes or "").strip().lower()
    area_clean = (area or "").strip().lower()
    combined_text = f"{purpose_clean} {address_clean} {notes_clean} {area_clean}"

    reasons: List[str] = []
    is_emergency = False
    confidence = 0.0

    # 1. Purpose Evaluation (Highest Weight)
    matched_purpose_desc = None
    for key, desc in CRITICAL_PURPOSES.items():
        if key in purpose_clean:
            matched_purpose_desc = desc
            break

    if matched_purpose_desc:
        is_emergency = True
        confidence += 0.90
        reasons.append(f"Purpose matches critical essential facility: {matched_purpose_desc}")

    # 2. Text Keyword Evaluation (Notes & Address)
    primary_matches = []
    for pattern in PRIMARY_EMERGENCY_KEYWORDS:
        if re.search(pattern, combined_text):
            # Clean up regex pattern to display as friendly term
            friendly_term = pattern.replace(r"\b", "").replace(r"[- ]?", "-").replace("[s]?", "")
            primary_matches.append(friendly_term)

    if primary_matches:
        is_emergency = True
        confidence = max(confidence, 0.85)
        reasons.append(f"Critical urgency keywords detected in details: {', '.join(primary_matches[:3])}")

    secondary_matches = []
    for pattern in SECONDARY_URGENCY_KEYWORDS:
        if re.search(pattern, combined_text):
            friendly_term = pattern.replace(r"\b", "").replace(r"[- ]?", "-")
            secondary_matches.append(friendly_term)

    # 3. Location / Scarcity Zone Evaluation
    detected_zone = None
    for zone in ACUTE_SCARCITY_ZONES:
        if zone in address_clean or zone in area_clean:
            detected_zone = zone.title()
            break

    if detected_zone:
        if secondary_matches or "school" in purpose_clean or "residential" in purpose_clean:
            # If in an acute scarcity zone and reports shortage or dry tank
            if secondary_matches:
                is_emergency = True
                confidence = max(confidence, 0.80)
                reasons.append(f"Acute water-scarcity zone ({detected_zone}) with shortage condition reported ({', '.join(secondary_matches[:2])})")
            else:
                reasons.append(f"Delivery address is located in recognized high-demand scarcity zone ({detected_zone})")
        else:
            reasons.append(f"Address located in designated scarcity zone ({detected_zone})")

    # Determine final Priority and Reason Summary
    if is_emergency:
        priority = "critical"
        reason_summary = "[AI Auto-Detected Emergency] " + "; ".join(reasons)
        confidence = min(round(confidence, 2), 0.99)
    else:
        # Standard classification
        if secondary_matches or detected_zone:
            priority = "high"
            reason_summary = "Standard Order - Elevated to High Priority: " + "; ".join(reasons) if reasons else "Standard priority order."
        else:
            priority = requested_priority if requested_priority in ["low", "normal", "high"] else "normal"
            reason_summary = "Standard Order: Evaluated as normal priority delivery."
        confidence = 0.95

    return {
        "is_emergency": is_emergency,
        "priority": priority,
        "reasons": reasons,
        "reason_summary": reason_summary,
        "confidence_score": confidence,
    }

