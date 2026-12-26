import { handler } from "../_shared/payment.ts";
Deno.serve(handler("create", (name) => Deno.env.get(name)));
