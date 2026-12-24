/**
 * How many millimetres a world unit is, as the renderer is built by it: it fixes its own real sizes by it, gravity
 * among them, as 9.81 m/s² in millimetres over this. A unit is a metre on this island, so it is 1,000, and every speed
 * handed to the particles is metres a second as it is, and so are their gravities.
 */
export const MM_PER_UNIT = 1000;
