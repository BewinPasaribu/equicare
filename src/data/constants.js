export const DEPARTMENTS = [
  { key: "pharma", label: "Pharma Non Pharma" },
  { key: "kosmetik", label: "Kosmetik" },
  { key: "ipc", label: "IPC" },
];

export function departmentLabel(key) {
  return DEPARTMENTS.find((d) => d.key === key)?.label || key;
}
