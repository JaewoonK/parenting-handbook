window.PARENTING_STAGES_EN = window.PARENTING_STAGES_EN || [];

window.PARENTING_STAGES_EN.push({
  id: 'ref',
  shortLabel: 'Reference',
  title: 'Always-On Reference · ER / Myths / Schedule / Car Seat',
  subtitle: 'Quick lookup tables for emergencies, vaccines & well-child visits, and car seat safety',
  topics: [
    {
      id: 'red-flags',
      title: 'ER & Urgent Care Red Flags',
      tldr: 'Infants change fast. Under 3 months with fever ≥100.4°F (38.0°C), labored breathing, dehydration, or white/bloody stool / bilious vomit require immediate care — never wait until morning.',
      myths: [
        {
          myth: 'Give fever medicine at night and wait until the clinic opens in the morning.',
          fact: 'Under 3 months, rectal temp ≥100.4°F (38.0°C) is ALWAYS an immediate ER evaluation (serious bacterial infections like UTI, sepsis, or meningitis can have few outward signs).'
        },
        {
          myth: 'If the temperature is only 99.8°F, it cannot be an emergency.',
          fact: 'How the baby LOOKS (limp, not feeding, struggling to breathe, pale/blue) matters more than the thermometer. Low temp ≤96.8°F (36.0°C) with lethargy is also an emergency.'
        }
      ],
      metrics: [
        { label: '0–3 mo fever', value: '≥100.4°F (38.0°C) rectal → no meds first, ER immediately' },
        { label: '3–6 mo fever', value: '≥101.3°F (38.5°C) or lethargic/poor feeding → call clinic' },
        { label: '6+ mo fever', value: '≥104°F (40°C), lasting 3+ days, or unwell → evaluate' },
        { label: 'Emergency numbers', value: 'Life-threatening: 911 / Poison Control: 1-800-222-1222' }
      ],
      sections: [
        {
          heading: 'Call 911 or Go Straight to ER',
          items: [
            'Breathing distress: skin sucking in between ribs or under neck (retractions), flaring nostrils, fast breathing ≥60/min, pauses ≥20s, blue lips/tongue.',
            'Responsiveness: hard to wake, limp/floppy, seizure (eyes rolling, stiffening/jerking).',
            'Temperature: under 3 months with ≥100.4°F (38.0°C) rectal, or ≤96.8°F (36.0°C) with lethargy.',
            'Choking / Ingestion / Allergy: silent choking, button battery or chemical/med swallow (Poison Control 1-800-222-1222 / ER), widespread hives + vomiting/swelling/trouble breathing.',
            'Head injury: fall from bed/table followed by vomiting, extreme drowsiness, unequal pupils, or crying >10 min.'
          ]
        },
        {
          heading: 'Same-Day Pediatrician / 24/7 Nurse Advice Line',
          items: [
            'Dehydration: no wet diaper for 6–8+ hours, crying without tears, dry mouth/tongue, sunken soft spot.',
            'Concerning vomit/stool: green/dark-yellow bile vomit, projectile vomiting every feed, white/gray/pale clay stool (take a photo!), bloody or tarry black stool.',
            'Rash: red/purple pinpoint spots (petechiae) that do not fade when pressed with a clear glass.',
            'Jaundice: starts within 24 hrs of birth, reaches palms/soles, or persists past 2 weeks.'
          ]
        },
        {
          heading: 'Notes to have ready when calling',
          items: [
            'Exact temperature, method (rectal/axillary), time taken, and any medicine dose/time.',
            '24-hour feeding total (oz/mL), wet diaper count, and photo of any unusual stool/rash.',
            'Baby’s latest weight (lb/kg) for accurate medication dosing.'
          ]
        }
      ],
      preview: 'Save your pediatrician’s 24/7 Nurse Advice Line and Poison Control (1-800-222-1222) in both parents’ phone contacts ahead of time.',
      redFlags: []
    },
    {
      id: 'all-myths',
      title: 'All Myths vs. Facts Index',
      tldr: 'Every common parenting myth across all stages in one fast review page. Click any item to jump straight to its full topic.',
      isMythIndex: true,
      myths: [],
      metrics: [],
      sections: [],
      preview: '',
      redFlags: []
    },
    {
      id: 'schedule',
      title: '0–12m Vaccines & Well-Child Visits (US AAP / CDC)',
      tldr: 'US CDC routine immunization schedule and AAP Bright Futures well-child visits. Preventive visits and standard vaccines are covered at $0 copay under most US health plans.',
      myths: [
        {
          myth: 'If baby looks healthy, it is fine to skip well-child visits.',
          fact: 'Growth curve shifts, jaundice, torticollis, hip dysplasia, and early developmental delays are easiest to correct when caught early at routine checkups.'
        },
        {
          myth: 'Getting multiple vaccines in one visit overloads a baby’s immune system.',
          fact: 'Combination and same-day schedules are extensively tested for safety. Babies handle thousands of environmental antigens daily; combined visits reduce stress and clinic trips.'
        }
      ],
      metrics: [
        { label: '0–1 mo visits', value: 'Newborn (days 3–5) · 1 month' },
        { label: '2–6 mo visits', value: '2 mo · 4 mo · 6 mo (core vaccine series)' },
        { label: '9–12 mo visits', value: '9 mo (ASQ screen) · 12 mo (1-yr shots + lead/iron blood check)' }
      ],
      sections: [
        {
          heading: 'US Routine Vaccine Schedule (CDC / AAP)',
          items: [
            'Birth (Hospital): HepB #1 + Vitamin K shot + eye ointment. For babies born during or entering RSV season (Oct–Mar) without maternal RSV vaccine (Abrysvo), RSV antibody (Beyfortus / nirsevimab) is recommended.',
            '1–2 months: HepB #2.',
            '2 months: DTaP #1, IPV #1, Hib #1, PCV #1, Rotavirus #1 (oral; combo vaccines like Pediarix/Pentacel/Vaxelis reduce needle pokes).',
            '4 months: DTaP #2, IPV #2, Hib #2, PCV #2, Rotavirus #2.',
            '6 months: DTaP #3, PCV #3, Hib #3 (brand-dependent), Rotavirus #3 (if RotaTeq), HepB #3 (6–18m), IPV #3 (6–18m), Flu (6m+, 2 doses 4 wks apart first season), COVID-19 (per current pediatric guidance).',
            '12 months: MMR #1, Varicella #1, HepA #1, Hib booster, PCV booster.'
          ]
        },
        {
          heading: 'Practical US clinic tips',
          items: [
            'Complete pre-check-in and developmental questionnaires (ASQ) in MyChart / your clinic portal before arriving.',
            'Ask for an updated weight-based Acetaminophen/Ibuprofen dosing chart at every visit.',
            'Download immunization records anytime from the portal — needed later for daycare/preschool.'
          ]
        }
      ],
      preview: 'After 12 months come 15-month and 18-month well-child visits (DTaP #4, HepA #2, M-CHAT autism screen) plus the first pediatric dentist visit by age 1.',
      redFlags: []
    },
    {
      id: 'car-seat',
      title: 'Car Seat & Winter Outing Safety (AAP / NHTSA)',
      tldr: 'Keep only 1 thin indoor layer between baby and the harness, with the chest clip strictly at armpit level. Never buckle baby wearing a puffy winter coat or snowsuit.',
      myths: [
        {
          myth: 'Buckle baby in a thick winter coat or puffy snowsuit so they stay warm in the car.',
          fact: 'Puffy coats compress flat during a crash, leaving dangerous slack that can allow a baby to eject from the harness. Buckle in 1 thin layer first, then tuck a blanket or shower-cap cover OVER the buckled straps.'
        },
        {
          myth: 'If baby falls asleep in the car seat, leave them sleeping in it on the floor at home.',
          fact: 'Off the car base or stroller, the recline angle changes so a newborn’s chin can slump onto the chest (positional asphyxia). Move baby to a firm, flat crib once indoors.'
        },
        {
          myth: 'Turn the car seat forward-facing at age 1 or when feet touch the seat back.',
          fact: 'AAP/NHTSA recommend staying rear-facing at least until age 2 and ideally until reaching the seat’s maximum rear-facing weight/height limit (often 35–50 lb). Bent legs are safe; neck protection comes first.'
        }
      ],
      metrics: [
        { label: 'Under harness', value: '1 thin indoor layer only (no coats, bulky fleece, or aftermarket inserts)' },
        { label: 'Chest clip height', value: 'Strictly at armpit level (never belly or neck)' },
        { label: 'Shoulder straps (rear-facing)', value: 'Coming out AT or JUST BELOW baby’s shoulders' },
        { label: 'Long drive breaks', value: 'Stop every ~2 hours to take baby out and stretch' }
      ],
      sections: [
        {
          heading: '5-second pre-drive check (Pinch Test)',
          items: [
            '1) Thin layer only: 1 thin onesie/sleeper under the straps; no third-party head cushions or thick liners behind baby.',
            '2) Pinch Test: try pinching the strap at the collarbone — your fingers should slide off with zero extra webbing slack. Straps lie flat with no twists.',
            '3) Chest clip: aligned directly across the armpits.',
            '4) Recline & tightness: check the seat’s built-in level indicator for newborn recline; tug at the belt path — seat should move <1 inch side-to-side or front-to-back.'
          ]
        },
        {
          heading: 'Winter driving & outdoor walks',
          items: [
            'In the car: buckle snugly in thin clothes, then lay a blanket over the harness or use a shower-cap style cover (never goes behind baby’s back; uncover as soon as the car warms up to prevent overheating).',
            'Stroller walks: cold air does not cause colds, though avoid long newborn exposure to bitter windchill/sub-freezing gusts. Unzip/remove heavy outer layers immediately upon coming back indoors.',
            'Free safety check: local fire/police departments and nhtsa.gov offer free car seat inspections by certified technicians (CPST).'
          ]
        }
      ],
      preview: 'Switch from an infant bucket seat to a rear-facing convertible car seat once baby’s head is within 1 inch of the top shell or hits the seat’s weight/height cap (typically 30–35 lb).',
      redFlags: [
        'Newborn’s head slumping forward with chin touching chest in the car seat → stop immediately, adjust seat recline angle, and clear airway.'
      ]
    },
    {
      id: 'screen-time',
      title: 'Screen Time & Media Limits (AAP / WHO)',
      tldr: 'No screen media under 18 months (live video-chatting with family is the only exception). Even background TV and frequent parent phone checks disrupt early language, focus, and attachment.',
      myths: [
        {
          myth: 'Educational baby videos help infants learn words and boost brain development early.',
          fact: 'Babies under 18 months struggle to transfer 2D screen content to real life ("video deficit"). Passive videos offer minimal learning and displace live human interaction needed for speech.'
        },
        {
          myth: 'Leaving the TV on in the background is harmless as long as the baby is playing with toys.',
          fact: 'AAP notes that background TV reduces how much parents talk and respond, and fragments a baby’s play and attention span.'
        },
        {
          myth: 'Video calls (FaceTime/Zoom with grandparents) count as forbidden screen time under 18 months.',
          fact: 'Live video-chatting is the one explicit AAP exception because family members respond in real time to the baby’s cues and sounds.'
        }
      ],
      metrics: [
        { label: '0–18 months', value: 'Avoid screen media (live family video-chatting only)' },
        { label: '18–24 months', value: 'Generally avoid (if used: brief high-quality media co-viewed with a parent)' },
        { label: '2–5 years', value: 'Max 1 hour/day of slow-paced, high-quality programs' },
        { label: 'Before bedtime', value: 'Screens off at least 1 hour before sleep (protects melatonin)' }
      ],
      sections: [
        {
          heading: 'Why early screens carry extra downsides',
          items: [
            'Speech delay risk: babies learn language through live eye contact, facial expressions, and back-and-forth ("serve and return") — not one-way audio from a screen.',
            'Attention & self-regulation: fast scene cuts and loud effects overstimulate dopamine, making slower real-world play (books, blocks) feel less engaging.',
            'Sleep & vision: blue light suppresses melatonin and disrupts night sleep; close-up handheld screens (phones/tablets) strain focusing muscles and raise myopia risk.'
          ]
        },
        {
          heading: 'Practical household habits (start from newborn stage)',
          items: [
            'Keep background TV off: keep screens out of baby’s line of sight while awake.',
            'Avoid mealtime, calming, and bedtime screens: using videos to feed or stop crying quickly becomes a hard habit to undo.',
            'Watch parent phone use ("technoference"): frequent phone checking during feeds/play lowers responsiveness to baby’s cues — set phones aside during face-to-face time.',
            'After age 2, choose distance: a living-room TV viewed from 6+ ft (2 m) away is gentler on developing eyes than a close-up phone or iPad.'
          ]
        }
      ],
      preview: 'Starting solids (6 months), restaurants, and flights are the first big screen-time temptations. Packing silicone teethers, suction-cup toys, and board books makes it much easier to stay screen-free through 18–24 months.',
      redFlags: []
    }
  ]
});
