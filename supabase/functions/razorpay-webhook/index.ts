import { handler } from "../_shared/payment.ts";
Deno.serve(handler("webhook", (name) => Deno.env.get(name)));
