export function createLevelMission(root) {
  const fields = [...root.querySelectorAll("[data-mission]")];
  const panels = root.querySelectorAll(".level-mission, .journal-page");
  let completed = false;
  const briefing = {
    title: root.querySelector("#level-title").textContent,
    description: "A vila foi tomada por criaturas. Um helicóptero fará a extração.",
    objective: "Atravesse a vila até a saída.",
    status: "Em andamento",
  };
  for (const field of fields) field.textContent = briefing[field.dataset.mission];

  return function completeTraversal() {
    if (completed) return;
    completed = true;
    for (const panel of panels) panel.setAttribute("data-mission-complete", "");
    for (const field of fields) {
      if (field.dataset.mission === "status") field.textContent = "Objetivo concluído";
      if (field.dataset.mission === "objective") field.textContent = "Saída da vila alcançada.";
    }
  };
}
