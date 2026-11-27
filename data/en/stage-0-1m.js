window.PARENTING_STAGES_EN = window.PARENTING_STAGES_EN || [];

window.PARENTING_STAGES_EN.push({
  id: '0-1m',
  shortLabel: '0–1 mo',
  title: '0–1 Month · Newborn',
  subtitle: 'Essentials: overheating, feeding, diapers, bath & cord, safe sleep',
  topics: [
    {
      id: 'temperature',
      title: 'Temperature & Overheating',
      tldr: 'Overheating is far riskier for newborns than feeling slightly cool. Colds come from viruses, not cool air, and overheating increases SIDS risk.',
      myths: [
        {
          myth: 'Cold hands and feet mean the baby is cold and needs extra layers.',
          fact: 'Newborn peripheral circulation is immature, so hands and feet normally feel cool or look slightly bluish. Always check the back of the neck, chest, or upper back.'
        },
        {
          myth: 'A slightly cool room will give the baby a cold.',
          fact: 'Colds are caused by viruses. A room that is too warm leads to sweating, heat rash, dehydration, and higher SIDS risk.'
        },
        {
          myth: 'Put a hat on indoors during sleep to keep the head warm.',
          fact: 'Babies release excess heat through their heads. Never use hats indoors for sleep.'
        }
      ],
      metrics: [
        { label: 'Ideal room temp', value: '68–72°F (20–22°C, AAP safe sleep)' },
        { label: 'Ideal humidity', value: '40–60% (use cool-mist humidifier in winter)' },
        { label: 'Normal body temp', value: '97.7–99.5°F (36.5–37.5°C)' },
        { label: 'Immediate ER threshold', value: '≥100.4°F (38.0°C) rectal under 3 months' }
      ],
      sections: [
        {
          heading: 'Dressing guidelines',
          items: [
            'Dress baby in the same layers an adult is comfortable in, plus at most 1 thin extra layer.',
            'Count a swaddle or sleep sack as 1 layer. Never stack loose blankets on top.',
            'Sweaty neck/back or flushed cheeks mean baby is too hot — remove a layer right away.',
            'In the car seat, never buckle baby in a bulky winter coat; dress in 1 thin layer under the harness, then drape a blanket over the straps.'
          ]
        },
        {
          heading: 'Taking temperature (US pediatric standard)',
          items: [
            'Under 3 months, ear/forehead thermometers are unreliable. A digital rectal thermometer is the gold standard pediatricians and ERs rely on.',
            'Wait 15–20 minutes after crying, bathing, or feeding if a reading seems slightly elevated.'
          ]
        }
      ],
      preview: 'Under 3 months, fever rules are completely different from older babies. Read "Vaccines & Fever" ahead of time so you never hesitate at 3 AM.',
      redFlags: [
        'Under 3 months with rectal temp ≥100.4°F (38.0°C): do NOT give fever medicine first — go straight to the ER or call your pediatrician immediately.',
        'Temp ≤96.8°F (36.0°C) with lethargy or bluish lips → immediate ER.'
      ]
    },
    {
      id: 'feeding',
      title: 'Breastfeeding & Formula',
      tldr: 'Tiny drops of colostrum are normal on days 1–2 (stomach is cherry-sized). No plain water before 6 months. Judge intake by wet diapers and weight gain, not pumping output.',
      myths: [
        {
          myth: 'Pumping only drops means my milk supply is too low.',
          fact: 'A day-1 newborn stomach holds just 5–7 mL (cherry size), and a baby nursing directly often transfers milk far more efficiently than a pump.'
        },
        {
          myth: 'Small sips of boiled water help with thirst or hiccups.',
          fact: 'No plain water before starting solids (~6 months). Breast milk and formula are 85%+ water; extra water stresses infant kidneys and risks hyponatremia (water intoxication).'
        },
        {
          myth: 'Newborns must be put on a strict 3–4 hour schedule from day one.',
          fact: 'Feed on demand in the first weeks (8–12 times/day, every 2–3 hours). Until birth weight is regained (~2 weeks), wake baby if sleeping >4 hours at night.'
        }
      ],
      metrics: [
        { label: 'Stomach size', value: 'Day 1: 5 mL → Day 3: 25 mL → 1 wk: 50 mL → 1 mo: 80–150 mL' },
        { label: 'Feeding frequency', value: '8–12 times/day (every 2–3 hrs)' },
        { label: 'Adequate intake sign', value: '6+ heavy wet diapers/day from day 5 onward' },
        { label: 'Formula prep (CDC)', value: '158°F (70°C)+ water then cool, or sterile Ready-to-Feed' }
      ],
      sections: [
        {
          heading: 'Breastfeeding essentials',
          items: [
            'Deep latch: wait for a wide-open mouth and bring baby onto the areola, not just the nipple tip, to prevent pain and cracking.',
            'Engorgement: brief warmth or direct nursing before a feed, then cool packs after feeds reduce swelling best.',
            'Vitamin D: give 400 IU vitamin D drops daily starting in the first few days if exclusively breastfed (or drinking <32 oz / 1 L of formula per day).'
          ]
        },
        {
          heading: 'Formula, burping & spit-up',
          items: [
            'Powdered formula is not sterile. For babies under 2 months or premature, CDC recommends mixing with water ≥158°F (70°C) to kill Cronobacter (then cooling to body temp) or using sterile Ready-to-Feed liquid formula.',
            'Hold upright 10–15 minutes after feeds and gently pat/rub the back. If no burp comes after 15 minutes, it is fine to lay baby down.',
            'Easy dribbling spit-up is normal ("happy spitter") due to an immature esophageal valve as long as baby gains weight well.'
          ]
        }
      ],
      preview: 'Around 3 weeks and 6 weeks, sudden cluster feeding (wanting to nurse every hour) is a normal growth spurt signaling your body to boost supply — not a failing supply.',
      redFlags: [
        'Forceful projectile vomiting after every feed (especially weeks 2–6) → check for pyloric stenosis.',
        'Green/dark-yellow bilious vomit or blood in vomit.',
        'Fewer than 6 wet diapers/day after day 5, dry mouth, or not back to birth weight by 2 weeks.'
      ]
    },
    {
      id: 'diaper',
      title: 'Diapers & Stool Guide',
      tldr: 'Diapers are the clearest dashboard for hydration and feeding. Green poop is usually normal; white/chalky stool and blood are the true red flags.',
      myths: [
        {
          myth: 'Green stool means something is wrong with the baby’s stomach.',
          fact: 'Fast digestion, normal bile oxidation, or iron in formula commonly turns stool green. If baby feeds and acts normally, green stool is fine.'
        },
        {
          myth: 'No poop for several days automatically means constipation.',
          fact: 'After ~1 month, exclusively breastfed babies can absorb almost everything and go 3–7 days without pooping. As long as the stool is soft (not hard pebbles), it is normal.'
        },
        {
          myth: 'Wipe more thoroughly with baby wipes when diaper rash appears.',
          fact: 'Friction and wipe preservatives worsen rash. Switch to rinsing with lukewarm water, air-dry completely, then apply a thick barrier cream.'
        }
      ],
      metrics: [
        { label: 'Stool progression', value: 'Days 1–2 black-green → Days 3–4 greenish-brown → Day 5+ yellow' },
        { label: 'Wet diapers', value: 'Day 1: 1 → Day 2: 2 → Day 5+: 6+ heavy/day' },
        { label: 'Change frequency', value: 'Every 2–3 hrs around feeds (poop immediately)' }
      ],
      sections: [
        {
          heading: 'Wiping & cord care tips',
          items: [
            'Girls: always wipe front to back to prevent urinary tract infections.',
            'Boys: never forcibly retract the foreskin; point the penis downward when fastening the diaper to prevent leaks up the belly.',
            'Before the umbilical stump falls off, fold the front diaper waistband down so the cord stays exposed and dry.'
          ]
        },
        {
          heading: '3-step diaper rash fix',
          items: [
            '1) Pause wipes → rinse with lukewarm running water and pat dry gently.',
            '2) Air-dry completely for 5–10 minutes (most effective step).',
            '3) Apply a thick "frosting" layer of zinc oxide cream (Desitin, Triple Paste) or Aquaphor/Vaseline. If no improvement in 3–4 days or bright red satellite dots appear (yeast), call the pediatrician.'
          ]
        }
      ],
      preview: 'Pink/orange brick-dust spots in diapers (urate crystals) can happen in days 1–3; if they persist past day 4–5, it signals low fluid intake.',
      redFlags: [
        'White, gray, or pale clay-colored stool → possible biliary atresia. Take a photo and contact the pediatrician immediately.',
        'Bright red blood in stool or tarry black stool after the meconium stage.',
        'No wet diaper for 6–8+ hours or dark, strong-smelling urine (dehydration).'
      ]
    },
    {
      id: 'bath',
      title: 'Bathing & Umbilical Cord',
      tldr: 'Newborns only need 2–3 baths per week. Stick to sponge baths until the umbilical stump falls off, and keep the cord dry rather than using alcohol.',
      myths: [
        {
          myth: 'Babies need a full soap bath every day.',
          fact: 'Daily soap baths strip delicate newborn skin. 2–3 baths per week is enough; daily, simply wipe the face, neck folds, hands, and diaper area.'
        },
        {
          myth: 'Clean the umbilical stump daily with rubbing alcohol.',
          fact: 'Current AAP/WHO guidelines recommend dry cord care — keeping it clean and dry lets it heal and detach faster without skin irritation.'
        },
        {
          myth: 'Dry inside the ear canal with cotton swabs after baths.',
          fact: 'Never insert cotton swabs into the ear canal (risk of pushing wax in or puncturing the eardrum). Only wipe the outer ear with a soft towel.'
        }
      ],
      metrics: [
        { label: 'Water temp', value: '98–100°F (37–38°C, test with wrist/thermometer)' },
        { label: 'Bath frequency', value: '2–3 times/week' },
        { label: 'Duration', value: '5–10 minutes max' },
        { label: 'Cord detachment', value: '1–2 weeks (usually under 3 weeks)' }
      ],
      sections: [
        {
          heading: 'Before vs. after cord falls off',
          items: [
            'Before detachment: sponge bath only; if the stump gets wet, gently pat dry right away.',
            'Never pull on a loose stump. A tiny drop or two of blood when it detaches is normal.',
            'Once the belly button is fully healed and dry, start tub baths.'
          ]
        },
        {
          heading: 'Practical bath flow & moisturizing',
          items: [
            'Avoid bathing right after a feed (spit-up risk). Lay out towel, diaper, outfit, and moisturizer before starting.',
            'Wash cleanest to dirtiest: face (plain water) → hair → body and creases (neck, armpits, groin).',
            'Pat dry (do not rub) and apply fragrance-free moisturizer within 3 minutes to lock in hydration.'
          ]
        }
      ],
      preview: 'You can turn baths into a bedtime wind-down cue around 3–4 months. Right now, short, calm, and safe is the only goal.',
      redFlags: [
        'Redness, swelling, warmth, pus, or foul odor around the umbilical area.',
        'Persistent bleeding after detachment or a moist pink bump (umbilical granuloma) that keeps oozing.',
        'Cord still attached past 3 weeks.'
      ]
    },
    {
      id: 'safe-sleep',
      title: 'Safe Sleep (SIDS Prevention)',
      tldr: 'Remember the ABCs: Alone, on their Back, in an empty Crib. Never let baby sleep in loungers, inclines, or with loose blankets/pillows.',
      myths: [
        {
          myth: 'Baby sleeps well in an inclined lounger, so overnight sleep there is fine.',
          fact: 'Inclined surfaces cause a newborn’s chin to slump onto the chest, narrowing the airway (positional asphyxia). Loungers are strictly for brief, awake, supervised use — never sleep.'
        },
        {
          myth: 'Sleeping on the back increases choking risk if baby spits up.',
          fact: 'Anatomically, when lying flat on the back, the trachea sits above the esophagus, making aspiration less likely. Stomach sleeping is the #1 SIDS risk factor.'
        },
        {
          myth: 'Add blankets for warmth and crib bumpers to prevent bumps.',
          fact: 'Blankets, pillows, stuffed toys, and crib bumpers all create suffocation hazards. Use a swaddle or sleep sack instead.'
        }
      ],
      metrics: [
        { label: 'Sleep position', value: 'Flat on the back for every nap and night' },
        { label: 'Sleep space', value: 'Room-sharing, separate crib/bassinet (at least 6 mo)' },
        { label: 'Surface', value: 'Firm, flat mattress with fitted sheet only' }
      ],
      sections: [
        {
          heading: 'Safe sleep checklist',
          items: [
            'Nothing in the crib except the baby (no pillows, head-shaping pillows, blankets, toys, or bumpers).',
            'Avoid bed-sharing, especially on couches/armchairs or when parents are exhausted, smoke, or used alcohol/sedating meds.',
            'Offering a pacifier at sleep times lowers SIDS risk (if breastfeeding, introduce once latch is established around 2–4 weeks; never attach clips/strings during sleep).'
          ]
        },
        {
          heading: 'Safe swaddling',
          items: [
            'Snug around the chest to calm the Moro startle reflex, leaving 2–3 adult fingers of space at the chest.',
            'Loose around the hips so legs bend freely in an "M" frog shape (tight straight legs risk hip dysplasia).',
            'Stop swaddling immediately at the first sign of attempting to roll (often 2–4 months, sometimes as early as 8 weeks).'
          ]
        }
      ],
      preview: 'The Moro startle reflex fades naturally around 3–4 months. Treat the swaddle as a temporary tool until rolling signs appear.',
      redFlags: [
        'Breathing pauses ≥20 seconds, bluish lips/face, or limpness → call 911 immediately.'
      ]
    },
    {
      id: 'holding-sleep',
      title: 'Sleep Training & Holding',
      tldr: 'Sleep training is NOT needed now. You cannot spoil a newborn — holding and responding promptly builds secure attachment and calms stress hormones.',
      myths: [
        {
          myth: 'Holding too much will spoil the baby so they will never sleep in a crib.',
          fact: 'Newborns cannot manipulate caregivers. Crying is their only survival signal; prompt soothing actually reduces crying later and builds emotional security.'
        },
        {
          myth: 'Start cry-it-out sleep training in the newborn stage to build good habits early.',
          fact: 'Newborns have not developed melatonin rhythms or circadian clocks yet. Sleep training is not recommended before 4 months.'
        },
        {
          myth: '30-minute naps mean something is wrong.',
          fact: 'Newborn sleep cycles are short (40–50 min) with 50% light REM sleep. Frequent waking and irregular naps are normal.'
        }
      ],
      metrics: [
        { label: 'Earliest sleep training', value: '4+ months (optional, never mandatory)' },
        { label: 'Total newborn sleep', value: '14–17 hrs/day in short 2–4 hr blocks' },
        { label: 'Newborn wake window', value: '45–60 min (including feeding)' }
      ],
      sections: [
        {
          heading: 'What actually helps right now',
          items: [
            'Differentiate day vs. night: bright natural light and normal household noise by day; dark, quiet, low-stimulation feeds/changes at night.',
            'Hold freely and do skin-to-skin contact — it regulates baby’s heart rate, temperature, and cortisol.',
            'Watch early sleepy cues (blank stare, yawning, rubbing eyes, turning away) before overtired crying kicks in.'
          ]
        },
        {
          heading: 'Parent survival tip',
          items: [
            'Split the night into shifts (e.g., 9 PM–2 AM and 2 AM–7 AM) so each parent gets at least one uninterrupted 4–5 hour block of sleep.'
          ]
        }
      ],
      preview: 'Night stretches start lengthening around 6–8 weeks, and circadian rhythm kicks in around 3–4 months — that is when simple bedtime routines start working.',
      redFlags: [
        'Excessively sleepy baby who will not wake to feed (>4 hours) or seems limp → check for low blood sugar, jaundice, or infection.'
      ]
    },
    {
      id: 'normal-quirks',
      title: 'Normal Newborn Quirks (Don’t Panic)',
      tldr: 'Hiccups, sneezing, baby acne, mild jaundice, and even tiny vaginal spotting in girls are mostly harmless results of maternal hormones and normal newborn immaturity.',
      myths: [
        {
          myth: 'Frequent sneezing and noisy breathing mean the baby caught a cold.',
          fact: 'Newborn nasal passages are tiny; sneezing clears normal lint and mucus. Without fever, cough, or poor feeding, it is not a cold.'
        },
        {
          myth: 'Hiccups bother the baby and must be stopped with water or a hat.',
          fact: 'Hiccups come from an immature diaphragm and rarely bother babies. They pass on their own in 10–20 minutes.'
        },
        {
          myth: 'Squeeze baby acne/milia or pick off yellow scalp flakes (cradle cap).',
          fact: 'Baby acne, milia, and cradle cap are driven by maternal hormones and clear naturally. Never squeeze or pick (infection risk).'
        }
      ],
      metrics: [
        { label: 'Physiologic jaundice', value: 'Starts day 2–3 → peaks day 4–5 → fades by 1–2 wks' },
        { label: 'Hormone quirks fade', value: 'Typically within 2–6 weeks' }
      ],
      sections: [
        {
          heading: 'Surprising but normal signs',
          items: [
            'False menses & breast buds: newborn girls can have slight bloody/mucus discharge, and boys/girls can have swollen breast buds from maternal estrogen. Never squeeze breast buds.',
            'Periodic breathing: brief rapid breaths followed by a 5–10 second pause during sleep is normal (≥20s pause or blue lips is an emergency).',
            'Goopy eyes & occasional cross-eyes: narrow tear ducts cause mild discharge (wipe inner-to-outer with warm damp cloth); brief eye crossing is normal until ~4 months.',
            'Peeling skin: peeling around wrists/ankles in weeks 1–2 is normal — just moisturize.'
          ]
        },
        {
          heading: 'Normal vs. concerning jaundice',
          items: [
            'Jaundice progresses head-to-toe: face → chest → belly → legs → palms/soles.',
            'Mild yellowing limited to face/chest with good feeding and wet diapers is common.',
            'In natural daylight, yellowing reaching the belly, thighs, or palms/soles warrants a prompt bilirubin check.'
          ]
        }
      ],
      preview: 'Around weeks 3–4, red bumps on the cheeks (baby acne/heat rash) often flare up. Keep the room cool (~70°F) and wash gently with water — it settles on its own.',
      redFlags: [
        'Jaundice appearing within 24 hours of birth, reaching palms/soles, or lasting past 2 weeks (especially with pale stool).',
        'Thick yellow/green eye pus with red, swollen eyelids.',
        'Rib retractions (skin pulling in between ribs) or fast breathing ≥60 breaths/min.'
      ]
    }
  ]
});
