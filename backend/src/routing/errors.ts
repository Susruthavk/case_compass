// An error the API can turn into a clean HTTP answer (status, short code, message).
export class RoutingError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
