// Imports that don't resolve: their values fall back to `any`, hiding SDK usage behind them.
import { stripe as shared } from "@acme/not-installed";
import "./styles.css";

export const viaShared = () => shared.customers.list();
