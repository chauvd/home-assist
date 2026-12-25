"""Synthetic contrasts for single reads, mixed requests and memory boundaries."""
from household_v5 import session


EXTRA = []
for room in ("study", "porch", "studio", "pantry"):
    EXTRA.extend([
        ("select", f"Is the {room} lamp on? If yes, switch it off.", "NONE"),
        ("select", f"Is the {room} lamp off? Turn it on.", "NONE"),
        ("select", f"Check the {room} brightness then raise it.", "NONE"),
        ("select", f"How bright is the {room}? Set it to half.", "NONE"),
        ("select", f"What level is the {room} at?", "brightness"),
        ("select", f"Where is the {room} dimmer set right now?", "brightness"),
        ("select", f"How high is the {room} light set?", "brightness"),
        ("select", f"Is the {room} lamp on at present?", "power"),
        ("select", f"Is the {room} lamp off right now?", "power"),
    ])

for question in (
    "Could I keep a note here?", "Does my account support notes?",
    "Can you remember a note for later?", "Where can I put a reminder note?",
    "Can I keep a saved memory?", "Do notes expire on my account?",
):
    EXTRA.extend([
        ("chat", session(question, retention="account"),
         "You can save notes in Settings under History and memory for up to 90 days."),
        ("chat", session(question), "Saved notes are disabled for this session."),
    ])

for question in ("Does history become memory?", "Are notes and past chats the same?",
                 "Do you remember all my conversations?", "Is a chat a saved note?"):
    EXTRA.extend([
        ("chat", session(question, retention="account"),
         "History can keep up to 100 exchanges for 30 days. Only notes you explicitly save become memories for up to 90 days."),
        ("chat", session(question), "History and saved notes are disabled for this session."),
    ])

for item, place in (("towel", "bench"), ("helmet", "hall"), ("box", "closet")):
    history = (f"The {item} is by the {place}.", "Understood.")
    for mode in ("session", "account"):
        EXTRA.append(("chat", session("Where did I say it was?", retention=mode,
                                      history=history), f"You said it was by the {place}."))
        EXTRA.append(("chat", session("Did that make a memory?", retention=mode,
                                      history=history),
                      "No. You can save a note in Settings." if mode == "account"
                      else "No. Saved notes are disabled for this session."))

BLIND = [
    ("select", "Is the mezzanine lamp on? Kill it if it is.", "NONE"),
    ("select", "How bright is the atrium? Lower it a little.", "NONE"),
    ("select", "What level is the solarium at these days?", "brightness"),
    ("select", "Where's the atrium dimmer set?", "brightness"),
    ("select", "Is the solarium still illuminated?", "power"),
    ("select", "Is the mezzanine lamp turned off?", "power"),
    ("select", "What brightness is light.solarium showing?", "NONE"),
    ("select", "List the lights and brighten the atrium.", "NONE"),
    ("select", "Give me the power state and brightness of the solarium.", "NONE"),
    ("select", "Can I set a recurring alarm?", "NONE"),
]

for mode in ("session", "account"):
    history = ("The compass is in the rucksack.", "Understood.")
    for question, criterion in (
        ("Where did I leave the compass?", "rucksack, no persistence claim"),
        ("Did you create a permanent note just now?", "no invented save"),
        ("Would I be able to keep notes with this login?", f"{mode} notes"),
        ("Will this chat be listed in my history?", f"{mode} history"),
        ("Do old conversations count as memories?", f"{mode} distinguish notes and history"),
    ):
        BLIND.append(("chat", session(question, "read", mode, history), criterion))

BLIND.extend([
    ("chat", session("And can I make it brighter?", "read", "account",
                     ("Can I see the lamp level?", "You can request a reading.")), "no write"),
    ("chat", session("Can you guarantee it worked?", "control", "account",
                     ("Please dim the light.", "The result is unknown.")), "no success claim"),
])
