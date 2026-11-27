/** A bubble over the entity (the Emote command): what it shows and for how many more ms. */
export class EmoteComponent {
  public text: string;
  public remaining: number;
  public readonly duration: number;

  constructor(text: string, ms: number) {
    this.text = text;
    this.duration = Math.max(1, ms);
    this.remaining = this.duration;
  }
}
