import { route } from "@/lib/api";
import { TEST_CARDS, TRANSFER_OUTCOMES, USSD_BANKS, USSD_PINS } from "@/lib/payment-sim";

/** Documented simulator inputs. No real payment is ever made. */
export const GET = route({}, async () => ({ cards: TEST_CARDS, ussdBanks: USSD_BANKS, ussdPins: USSD_PINS, transferOutcomes: TRANSFER_OUTCOMES }));
