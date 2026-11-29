/** Thrown by service functions when the actor lacks permission; actions turn it into `{ error: "forbidden" }`. */
export class ForbiddenError extends Error {
  constructor() {
    super("forbidden");
  }
}
