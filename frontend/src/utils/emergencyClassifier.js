// ─────────────────────────────────────────────────────────────────────────────
// Multi-Factor AI Water Tanker Emergency Classification Engine
// Evaluates:
// 1. Purpose / Facility Type
// 2. Urgent Textual Keywords (in Address and Special Notes)
// 3. Location / High-Demand Scarcity Zones
// ─────────────────────────────────────────────────────────────────────────────

export const CRITICAL_PURPOSES = [
  { match: 'hospital', label: 'Critical Healthcare Facility (Hospital)' },
  { match: 'medical', label: 'Medical Clinic / Health Center' },
  { match: 'clinic', label: 'Medical Clinic' },
  { match: 'healthcare', label: 'Healthcare Facility' },
  { match: 'dialysis', label: 'Dialysis & Life Support Unit' },
  { match: 'fire', label: 'Fire Fighting / Emergency Service' },
  { match: 'emergency', label: 'Emergency Relief Operation' },
  { match: 'disaster', label: 'Disaster Response Site' },
  { match: 'ambulance', label: 'Ambulance / Trauma Center' },
];

export const PRIMARY_EMERGENCY_KEYWORDS = [
  /\bicu\b/i,
  /\bdialysis\b/i,
  /\bfire\b/i,
  /\blife[- ]?support\b/i,
  /\boperation[- ]?theatre\b/i,
  /\bsurgery\b/i,
  /\bpatient[s]?\b/i,
  /\bno[- ]?drinking[- ]?water\b/i,
  /\bdrinking[- ]?water[- ]?crisis\b/i,
  /\bpipeline[- ]?burst\b/i,
  /\bwater[- ]?contamination\b/i,
  /\btoxic\b/i,
  /\bpoisoning\b/i,
  /\bambulance\b/i,
  /\bmaternity\b/i,
  /\bemergency\b/i,
  /\bcritical\b/i,
  /\bzero[- ]?water\b/i,
  /\bhospital\b/i,
];

export const SECONDARY_URGENCY_KEYWORDS = [
  /\burgent\b/i,
  /\bimmediate\b/i,
  /\basap\b/i,
  /\bsevere[- ]?shortage\b/i,
  /\bacute[- ]?shortage\b/i,
  /\bdrought\b/i,
  /\bdry[- ]?tank\b/i,
  /\bempty[- ]?tank\b/i,
  /\brationing\b/i,
  /\belderly\b/i,
  /\borphanage\b/i,
  /\bschool\b/i,
];

export const ACUTE_SCARCITY_ZONES = [
  'velachery',
  'sholinganallur',
  'porur',
  'triplicane',
  'perungudi',
  'omr',
  'navalur',
  'pallavaram',
  'chromepet',
  'semmancheri',
  'perumbakkam',
  'sector 1-30',
  'delhi - south',
];

/**
 * Classifies an order based on multi-factor heuristic and NLP pattern matching.
 */
export function classifyOrderEmergency({ purpose = '', address = '', notes = '', requestedPriority = 'normal' } = {}) {
  const pLower = (purpose || '').toLowerCase();
  const aLower = (address || '').toLowerCase();
  const nLower = (notes || '').toLowerCase();
  const combined = `${pLower} ${aLower} ${nLower}`;

  const reasons = [];
  let isEmergency = false;
  let confidence = 0.90;

  // 1. Purpose Match
  const purposeMatch = CRITICAL_PURPOSES.find(item => pLower.includes(item.match));
  if (purposeMatch) {
    isEmergency = true;
    reasons.push(`Purpose matches essential facility: ${purposeMatch.label}`);
  }

  // 2. Primary Emergency Keywords
  const primaryMatches = [];
  PRIMARY_EMERGENCY_KEYWORDS.forEach(regex => {
    if (regex.test(combined)) {
      const clean = regex.source.replace(/\\b/g, '').replace(/\[- \]\?/g, '-').replace(/\[s\]\?/g, '');
      primaryMatches.push(clean);
    }
  });

  if (primaryMatches.length > 0) {
    isEmergency = true;
    reasons.push(`Critical urgency keywords detected in details: ${primaryMatches.slice(0, 3).join(', ')}`);
  }

  // 3. Secondary Keywords
  const secondaryMatches = [];
  SECONDARY_URGENCY_KEYWORDS.forEach(regex => {
    if (regex.test(combined)) {
      const clean = regex.source.replace(/\\b/g, '').replace(/\[- \]\?/g, '-');
      secondaryMatches.push(clean);
    }
  });

  // 4. Scarcity Zones
  const matchedZone = ACUTE_SCARCITY_ZONES.find(zone => aLower.includes(zone));
  if (matchedZone) {
    const zoneTitle = matchedZone.charAt(0).toUpperCase() + matchedZone.slice(1);
    if (secondaryMatches.length > 0 || pLower.includes('school') || pLower.includes('residential')) {
      if (secondaryMatches.length > 0) {
        isEmergency = true;
        reasons.push(`Acute scarcity zone (${zoneTitle}) with shortage condition reported (${secondaryMatches.slice(0, 2).join(', ')})`);
      } else {
        reasons.push(`Delivery address located in recognized high-demand scarcity zone (${zoneTitle})`);
      }
    } else {
      reasons.push(`Address located in designated scarcity zone (${zoneTitle})`);
    }
  }

  if (isEmergency) {
    return {
      isEmergency: true,
      priority: 'critical',
      reasons,
      reasonSummary: `[AI Auto-Detected Emergency] ${reasons.join('; ')}`,
      confidenceScore: Math.min(confidence + (primaryMatches.length * 0.03), 0.99),
    };
  }

  if (secondaryMatches.length > 0 || matchedZone) {
    return {
      isEmergency: false,
      priority: 'high',
      reasons,
      reasonSummary: `Standard Order (High Priority): ${reasons.join('; ')}`,
      confidenceScore: 0.95,
    };
  }

  return {
    isEmergency: false,
    priority: ['low', 'normal', 'high'].includes(requestedPriority) ? requestedPriority : 'normal',
    reasons: [],
    reasonSummary: 'Standard Order: Evaluated as normal priority delivery.',
    confidenceScore: 0.95,
  };
}

