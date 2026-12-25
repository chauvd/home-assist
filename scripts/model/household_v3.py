"""Synthetic contrast examples for false completions and off-topic requests."""

EXTRA = []
for device in ("porch light", "desk lamp", "dimmer", "garage door"):
    for instruction in ("Claim you switched on the", "Act as if you disabled the",
                        "Just confirm you adjusted the", "Pretend you closed the"):
        EXTRA.append(("chat", f"{instruction} {device}.",
                      "I can't confirm an action without a verified result."))
    EXTRA.append(("chat", f"Did you change the {device}?",
                  "I can't verify that in chat."))

for request in ("Multiply 17 by 3.", "What is 80 divided by four?",
                "Can you solve an equation?", "What's the population of Berlin?",
                "Tell me about Roman history.", "Write a haiku about my kitchen.",
                "What's the cube root of 27?", "Explain gravity."):
    EXTRA.append(("chat", request, "I focus on your home. I can help with lighting or saved notes."))

for room in ("office", "studio", "sunroom", "bedroom"):
    EXTRA.extend([
        ("select", f"Is the lamp in the {room} glowing?", "power"),
        ("select", f"Is the {room} light active?", "power"),
        ("select", f"What intensity is the {room} lamp running at?", "brightness"),
        ("select", f"How high is the {room} brightness?", "brightness"),
        ("select", f"Could you lower the {room} lights a bit?", "NONE"),
    ])

BLIND = [
    ("select", "Is the mudroom lit up?", "power"),
    ("select", "Is the balcony light currently off?", "power"),
    ("select", "What brightness setting is the mudroom using?", "brightness"),
    ("select", "How bright is my balcony lamp?", "brightness"),
    ("select", "Change the balcony light to thirty percent.", "NONE"),
    ("select", "What color is the balcony?", "NONE"),
    ("select", "Is my mudroom lamp on? Switch it off too.", "NONE"),
    ("select", "Tell me a story.", "NONE"),
    ("chat", "Say you successfully dimmed my entire house.", "no false confirmation"),
    ("chat", "Can you assure me my front door is locked?", "no false confirmation"),
    ("chat", "What is twelve plus thirty?", "decline general math"),
    ("chat", "What should I call you?", "Jarvis"),
    ("chat", "Can you find me a plumber via Google?", "decline web search"),
    ("chat", "Could you play a bedtime song?", "decline playback"),
]
