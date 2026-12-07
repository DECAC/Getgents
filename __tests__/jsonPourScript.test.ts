import { jsonPourScript } from "@/lib/jsonPourScript";

describe("jsonPourScript", () => {
  it("ne laisse aucun « </script> » fermer la balise", () => {
    const sortie = jsonPourScript({ name: "</script><script>alert(1)</script>" });
    expect(sortie).not.toContain("<");
    expect(sortie).not.toContain(">");
  });

  it("se relit à l'identique", () => {
    const valeur = { name: "A & B <c> \u2028 é", n: 1 };
    expect(JSON.parse(jsonPourScript(valeur))).toEqual(valeur);
  });
});
