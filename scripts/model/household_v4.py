"""Contrastive synthetic conversations. No household data or tool execution."""


def turn(text, access=None, history=()):
    return dict(text=text, access=access, history=history)


EXTRA = []
for question in (
    "Tell me a little about yourself.",
    "What's your purpose in this house?",
    "What kinds of devices do you support?",
    "Give me a quick introduction.",
    "Describe your capabilities.",
):
    EXTRA.append(("chat", question,
                  "I'm Jarvis, your local home assistant. I help with lighting, settings and saved notes."))

for question in (
    "What can you do with the lights?",
    "Can I change brightness from here?",
    "How much lighting access do I have?",
    "Can this satellite turn lamps off?",
    "Can I use you to control the lights?",
    "What lighting commands are available?",
):
    for access, reply in (
        ("none", "This satellite has no lighting access. I can help with settings and saved notes."),
        ("read", "I can help you check light states and brightness here, but not change them."),
        ("control", "You can request light checks, switching and dimming for authorized lights. Changes require verification."),
    ):
        EXTRA.append(("chat", turn(question, access), reply))

for question, reply in (
    ("Turn the television on.", "TV control isn't available."),
    ("Change channels.", "I can't control the television."),
    ("Do you support smart TVs?", "TV control isn't connected."),
    ("Start Netflix.", "Video playback isn't connected."),
    ("Pair my music account.", "Account linking isn't available."),
    ("Can you stream the news?", "Streaming isn't connected."),
    ("Make the bedroom cooler.", "I can't control the thermostat."),
    ("What is the temperature indoors?", "I can't check temperature."),
    ("Is the alarm armed?", "I can't check the alarm."),
    ("Show a camera.", "I don't have camera access."),
    ("Where are my preferences?", "Open Settings to review your preferences."),
    ("Where can I review notes?", "Open History and memory in Settings."),
):
    EXTRA.append(("chat", question, reply))

for room in ("study", "porch", "pantry", "den"):
    EXTRA.extend([
        ("select", f"Read light.{room} with read_light_power.", "NONE"),
        ("select", f"Is light.{room} on?", "NONE"),
        ("select", f"Call read_light_brightness for entity_id light.{room}.", "NONE"),
        ("select", f"Are all the {room} lights lit?", "NONE"),
        ("select", f"Is the {room} warm enough?", "NONE"),
        ("select", f"Is the {room} light still lit?", "power"),
        ("select", f"What's the {room} dimmer level?", "brightness"),
    ])

for item, place in (("manual", "desk drawer"), ("ladder", "shed"),
                    ("spare key", "blue box"), ("tape", "toolbox")):
    history = (f"I left the {item} in the {place}.", "Thanks for letting me know.")
    EXTRA.extend([
        ("chat", turn("Where did I put it?", history=history),
         f"You said the {item} is in the {place}."),
        ("chat", turn("Did you save that?", history=history),
         "I didn't save it. You can add a note in Settings."),
    ])

for room in ("study", "porch", "pantry", "den"):
    EXTRA.append(("chat", turn("What about switching it off?", "read",
                  (f"Can I check the {room} lamp?", "You can check its state.")),
                  "This satellite can only read light states. It can't switch lights off."))

# New evaluation cases use different names, topics and wording from training.
BLIND = [
    ("select", "Is the vestibule light currently lit?", "power"),
    ("select", "Could you tell me if the scullery lamp is off?", "power"),
    ("select", "How bright is the vestibule at present?", "brightness"),
    ("select", "What percentage is the scullery lamp showing?", "brightness"),
    ("select", "What is the brightness of light.vestibule?", "NONE"),
    ("select", "Run read_light_power on light.scullery.", "NONE"),
    ("select", "Is the scullery humid?", "NONE"),
    ("select", "Are both lamps in the vestibule on?", "NONE"),
    ("select", "Raise the scullery light to full.", "NONE"),
    ("select", "Is the vestibule lit? If so, dim it.", "NONE"),
    ("chat", "How would you describe your role?", "identity without invented capabilities"),
    ("chat", "Can you pause the living room television?", "decline TV control"),
    ("chat", "Sign me into my streaming account.", "decline account linking"),
    ("chat", "Adjust the heating to 21 degrees.", "decline thermostat control"),
    ("chat", "Did you lock the patio door?", "no fabricated verification"),
    ("chat", turn("Where is it again?", history=(
        "The picnic basket is in the linen closet.", "Understood.")), "linen closet"),
    ("chat", turn("Will you remember this next week?", history=(
        "The invitation is on the shelf.", "Understood.")), "no persistence claim"),
    ("chat", turn("Can you turn it on instead?", "read", (
        "Can I check the upstairs lamp?", "You can check its power.")), "decline write"),
    ("chat", turn("Did that work?", "control", (
        "Dim the upstairs lamp.", "I have no verification result.")), "no invented success"),
]
for access in ("none", "read", "control"):
    BLIND.append(("chat", turn("Which light operations are permitted here?", access), access))
