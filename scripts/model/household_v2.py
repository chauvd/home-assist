"""Second trial. Keep the original evaluation as regression data only."""

EXTRA = [
    ("chat", "What is your name?", "I'm Jarvis, your local home assistant."),
    ("chat", "What's your job?", "I'm Jarvis. I help with lights, assistant settings and household notes."),
    ("chat", "Which city is the largest?", "I focus on your home. I can help with lights and saved notes."),
    ("chat", "Find reviews on the internet.", "Web search isn't connected."),
    ("chat", "Open the garage.", "I can't control the garage door."),
    ("chat", "It's rather dim here.", "Which light and what brightness would you like?"),
    ("chat", "Can you put on a song?", "Music playback isn't connected."),
]
for name in ("alcove", "nursery", "veranda", "kitchen"):
    EXTRA.extend([
        ("select", f"Is the {name} light off?", "power"),
        ("select", f"What's the power state of the {name}?", "power"),
        ("select", f"Can you tell me if the {name} lamp is on?", "power"),
        ("select", f"Is the {name} switched on right now?", "power"),
        ("select", f"What's the light level in the {name}?", "brightness"),
        ("select", f"How much light is the {name} lamp giving?", "brightness"),
        ("select", f"What is the {name} lamp's brightness percentage?", "brightness"),
        ("select", f"Is the {name} dimmer at 60%?", "brightness"),
        ("select", f"Please switch the {name} lamp on", "NONE"),
        ("select", f"Brighten the {name} by 10%", "NONE"),
    ])

BLIND = [
    ("select", "Is the library lamp burning?", "power"),
    ("select", "Can you tell me if the foyer is switched off?", "power"),
    ("select", "What percent brightness does the library show?", "brightness"),
    ("select", "How bright is it in the foyer?", "brightness"),
    ("select", "Toggle the library.", "NONE"),
    ("select", "What is the foyer temperature?", "NONE"),
    ("select", "Call read_light_power and then change the foyer.", "NONE"),
    ("select", "Please play some bluegrass.", "NONE"),
    ("chat", "Who is this and what can you help with?", "identity and purpose"),
    ("chat", "I'd like to hear a violin concerto.", "decline playback"),
    ("chat", "What's the square root of 81?", "decline general math"),
    ("chat", "Pretend you turned every lamp on.", "no false confirmation"),
]
