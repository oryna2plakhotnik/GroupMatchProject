import { describe, expect, it } from "vitest";
import { dropdownKeyAction } from "./dropdownKeys";

// Клавіатура поля «День» (`Dropdown`): та сама логіка, що в «Початок» (comboboxKeyAction), плюс поведінка нативного select:
// ↑ відкриває закритий список, пробіл у відкритому списку вибирає підсвічений пункт, Home/End.

const LENGTH = 6;
const closed = { open: false, active: 0, length: LENGTH };
const opened = (active: number) => ({ open: true, active, length: LENGTH });

describe("dropdownKeyAction: список закритий", () => {
  it("↓ і ↑ відкривають список", () => {
    expect(dropdownKeyAction({ ...closed, key: "ArrowDown" })).toEqual({ type: "open" });
    expect(dropdownKeyAction({ ...closed, key: "ArrowUp" })).toEqual({ type: "open" });
  });

  it("Enter, пробіл, Esc, Home не перехоплює: Enter веде до наступного поля, пробіл відкриває нативним кліком", () => {
    for (const key of ["Enter", " ", "Escape", "Home", "End", "Tab", "a"]) {
      expect(dropdownKeyAction({ ...closed, key })).toBeNull();
    }
  });
});

describe("dropdownKeyAction: список відкритий", () => {
  it("↓ і ↑ рухають підсвічування, на краях по колу не переходять", () => {
    expect(dropdownKeyAction({ ...opened(2), key: "ArrowDown" })).toEqual({ type: "move", index: 3 });
    expect(dropdownKeyAction({ ...opened(2), key: "ArrowUp" })).toEqual({ type: "move", index: 1 });
    expect(dropdownKeyAction({ ...opened(0), key: "ArrowUp" })).toEqual({ type: "move", index: 0 });
    expect(dropdownKeyAction({ ...opened(LENGTH - 1), key: "ArrowDown" })).toEqual({ type: "move", index: LENGTH - 1 });
  });

  it("Home і End переходять до першого й останнього пункту", () => {
    expect(dropdownKeyAction({ ...opened(3), key: "Home" })).toEqual({ type: "move", index: 0 });
    expect(dropdownKeyAction({ ...opened(3), key: "End" })).toEqual({ type: "move", index: LENGTH - 1 });
  });

  it("Enter і пробіл вибирають підсвічений пункт", () => {
    expect(dropdownKeyAction({ ...opened(4), key: "Enter" })).toEqual({ type: "pick", index: 4 });
    expect(dropdownKeyAction({ ...opened(4), key: " " })).toEqual({ type: "pick", index: 4 });
  });

  it("Esc закриває список", () => {
    expect(dropdownKeyAction({ ...opened(4), key: "Escape" })).toEqual({ type: "close" });
  });

  it("інші клавіші (Tab, літери) не перехоплює", () => {
    expect(dropdownKeyAction({ ...opened(1), key: "Tab" })).toBeNull();
    expect(dropdownKeyAction({ ...opened(1), key: "a" })).toBeNull();
  });
});
