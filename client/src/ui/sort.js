export function byText(pick) {
  return (left, right) => String(pick(left) || "").localeCompare(String(pick(right) || ""), "ru");
}

export function byNumber(pick, direction = 1) {
  return (left, right) => (Number(pick(left)) - Number(pick(right))) * direction;
}

export function byDate(pick, direction = -1) {
  return (left, right) => (new Date(pick(left) || 0) - new Date(pick(right) || 0)) * direction;
}

export function arranged(list, compare) {
  return [...list].sort(compare);
}
