/** The Trainer Team component of an entity (`creatures.trainerTeam`): which trainer it is and, when set, the team it battles with instead. */
export interface TrainerTeamMember {
  species: string;
  level: number;
}

export class TrainerTeamComponent {
  /** A record of the `creatures.trainers` collection ('' = none). */
  public readonly trainer: string;
  /** The team listed on the node; empty = the trainer's own team. */
  public readonly team: readonly TrainerTeamMember[];

  constructor(trainer: string, team: readonly TrainerTeamMember[]) {
    this.trainer = trainer;
    this.team = team;
  }
}

/** Reads the node's props as the editor stores them (a hand-edited file may hold anything). */
export function readTrainerTeam(props: Record<string, unknown>): TrainerTeamComponent {
  const team = Array.isArray(props.team)
    ? props.team.flatMap((m): TrainerTeamMember[] => {
        if (typeof m !== "object" || m === null) return [];
        const { species, level } = m as Record<string, unknown>;
        return typeof species === "string" && species !== "" ? [{ species, level: typeof level === "number" && Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 5 }] : [];
      })
    : [];
  return new TrainerTeamComponent(typeof props.trainer === "string" ? props.trainer : "", team);
}
