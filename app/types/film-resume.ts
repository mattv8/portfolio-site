export interface FilmResume {
  contactEmail: string;
  experience: { lead: string; text: string }[];
  editingSoftware: string[][];
  personalEquipment: string[][];
  professionalCameras: string[][];
  projectGroups: {
    id: string;
    title: string;
    url?: string;
    projects: { videoId: string; title: string; role: string; date: string; note?: string }[];
  }[];
}
