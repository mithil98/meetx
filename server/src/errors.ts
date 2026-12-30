/** An error whose message is safe to show to the user. All other errors only go to our log. */
export class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const notValid = () => new Refused(400, 'Something in this request is not valid.');
export const notSignedIn = () => new Refused(401, 'Sign in first.');
