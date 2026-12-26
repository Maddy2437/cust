import { handler } from "../_shared/payment.ts";
Deno.serve(handler("verify", (name) => Deno.env.get(name)));
