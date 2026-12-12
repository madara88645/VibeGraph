from .planner import create_step


def test_focus_duration():
    step = create_step("python", 1, "needs_focus_time")
    assert step["minutes"] == 35
    assert create_step("python", 1, "on_track")["minutes"] == 25
