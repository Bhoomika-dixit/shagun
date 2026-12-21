export const subjects = { bride: "Bride", groom: "Groom", both: "Both" } as const;
export type About = keyof typeof subjects;
export type Moment = { id: string; guest_name: string; about: About; memory: string; note: string };
export type ReviewMoment = Moment & { display: boolean; consent: boolean; created_at: string };
export const momentFields = "id,guest_name,about,memory,note";
