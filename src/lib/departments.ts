export interface Department { id: string; name: string }

export const DEPARTMENTS: Department[] = [
  { id: "cse", name: "Computer Science and Engineering" },
  { id: "aiml", name: "Artificial Intelligence and Machine Learning" },
  { id: "ds", name: "Data Science" },
  { id: "cyber", name: "Cyber Security" },
  { id: "it", name: "Information Technology" },
  { id: "ece", name: "Electronics and Communication Engineering" },
  { id: "eee", name: "Electrical and Electronics Engineering" },
  { id: "mech", name: "Mechanical Engineering" },
  { id: "civil", name: "Civil Engineering" },
  { id: "chem-eng", name: "Chemical Engineering" },
  { id: "biotech", name: "Biotechnology and Biomedical Engineering" },
  { id: "maths", name: "Mathematics" },
  { id: "physics", name: "Physics" },
  { id: "chemistry", name: "Chemistry" },
  { id: "mba", name: "Management Studies" },
  { id: "pharmacy", name: "Pharmacy" },
  { id: "medicine", name: "Medicine and Health Sciences" },
  { id: "humanities", name: "Humanities and Social Sciences" },
];

export const departmentName = (id: string) => DEPARTMENTS.find((d) => d.id === id)?.name ?? id;
