/** Where the game finds a graphic of the library (the asset sync copies the ones in use there). */
export const pictureUrl = (id: string): string => `graphics/${id.split("/").map(encodeURIComponent).join("/")}`;
