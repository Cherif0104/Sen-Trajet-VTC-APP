import { describe, expect, it } from "vitest";
import { backspaceAt, emptyPin, isComplete, isTrivialPin, moveFocus, pinValue, typeAt } from "@/lib/pin-input";
import { formValues } from "@/lib/action-state";

describe("PinInput — logique de saisie", () => {
  it("avance d'une case à chaque chiffre", () => {
    let s = { digits: emptyPin(4), focus: 0 };
    for (const ch of "2468") s = typeAt(s.digits, s.focus, ch);
    expect(pinValue(s.digits)).toBe("2468");
    expect(s.focus).toBe(3);
    expect(isComplete(s.digits)).toBe(true);
  });

  it("ignore les caractères non numériques", () => {
    const s = typeAt(emptyPin(4), 0, "a");
    expect(pinValue(s.digits)).toBe("");
    expect(s.focus).toBe(0);
  });

  it("répartit un code collé sur toutes les cases, même depuis une case du milieu", () => {
    const full = typeAt(emptyPin(6), 3, "48 26 19");
    expect(pinValue(full.digits)).toBe("482619");
    expect(full.focus).toBe(5);
    const partial = typeAt(["1", "", "", ""], 1, "35");
    expect(partial.digits).toEqual(["1", "3", "5", ""]);
    expect(partial.focus).toBe(3);
  });

  it("efface la case courante puis revient à la précédente", () => {
    const a = backspaceAt(["2", "4", "6", ""], 3);
    expect(a.digits).toEqual(["2", "4", "", ""]);
    expect(a.focus).toBe(2);
    const b = backspaceAt(["2", "4", "6", "8"], 3);
    expect(b.digits).toEqual(["2", "4", "6", ""]);
    expect(b.focus).toBe(3);
    expect(backspaceAt(emptyPin(4), 0).focus).toBe(0);
  });

  it("borne les flèches aux extrémités", () => {
    expect(moveFocus(0, -1, 4)).toBe(0);
    expect(moveFocus(3, 1, 4)).toBe(3);
    expect(moveFocus(1, 1, 6)).toBe(2);
  });

  it("détecte les codes triviaux", () => {
    for (const pin of ["0000", "1234", "4321", "0123", "9876", "8901", "1212", "2580", "111111", "123456", "654321"]) expect(isTrivialPin(pin)).toBe(true);
    for (const pin of ["2468", "4826", "5937", "482619"]) expect(isTrivialPin(pin)).toBe(false);
  });

  it("ne renvoie jamais les codes au navigateur après une erreur", () => {
    const fd = new FormData();
    for (const [k, v] of [["phone", "770000101"], ["password", "2468"], ["confirm", "2468"], ["currentPin", "2468"], ["newPin", "8264"], ["confirmPin", "8264"], ["pinLength", "6"]]) fd.set(k, v);
    expect(formValues(fd)).toEqual({ phone: "770000101", pinLength: "6" });
  });
});
