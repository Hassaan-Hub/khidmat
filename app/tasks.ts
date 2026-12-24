export const statuses = ["To do", "In progress", "Done"];
export const categories = ["Design", "Development", "Research", "Marketing", "Planning"];
export const priorities = ["High", "Medium", "Low"];
export type Task = {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: string;
};
