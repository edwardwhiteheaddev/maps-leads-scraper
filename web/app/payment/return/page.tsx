import { Suspense } from "react";
import { ReturnClient } from "./ReturnClient";

export default function PaymentReturnPage() {
    return (
        <Suspense>
            <ReturnClient />
        </Suspense>
    );
}
