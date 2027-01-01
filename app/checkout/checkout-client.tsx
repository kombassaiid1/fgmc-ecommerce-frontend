"use client";

import { OrderSteps } from "@/components/cart/order-steps";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import countries from "world-countries";
import flags from "react-phone-number-input/flags";
import { AlertCircle,
  Building2,
  Check,
  ChevronDown,
  CreditCard,
  DoorOpen,
  Fingerprint,
  Hash,
  Home,
  LockKeyhole,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Save,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  Truck,
  User,
  X,
} from "lucide-react";
import { VacationReminder } from "@/components/vacation-reminder";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneField, type PhoneFieldHandle } from "@/components/shared/phone-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getImageUrl } from "@/lib/api";
import { PAYMENT_LABELS } from "@/lib/payment-label";
import { getShippingQuote, type ColissimoRelay, type GlsRelay, type ShippingQuote } from "@/lib/api/shipping";
import { ColissimoDelivery } from "./colissimo-delivery";
import { ColissimoDeliveryDate } from "./colissimo-delivery-date";
import { GlsDelivery } from "./gls-delivery";
import {
  createAuthenticatedOrder,
  createClientAddress,
  deleteClientAddress,
  getClientAddresses,
  updateClientAddress,
  type OrderItemPayload,
  type OrderTotalsPayload,
} from "@/lib/api/orders";
import { getClientProfile, loginClient, signupClient } from "@/lib/api/clients";
import {
  createStripeCheckoutSession,
  getStripePublicConfig,
  type StripePublicConfig,
} from "@/lib/api/stripe";
import { getPayPalPublicConfig, type PayPalPublicConfig } from "@/lib/api/paypal";
import { PayLaterMessage } from "@/components/payments/pay-later-message";
import { PayPalButtons } from "@/components/payments/paypal-buttons";
import { PaymentChoices } from "@/components/payments/payment-choices";
import { BANK_TRANSFER_MESSAGE } from "@/components/payments/bank-instructions";
import { ChequeInstructions } from "@/components/payments/cheque-instructions";
import { OrderConfirmation, keepOrderInAddress } from "./order-confirmation";
import { PayPalPayment } from "./paypal-payment";
import {
  clearClientSession,
  getClientSession,
  saveClientSession,
  subscribeToClientSession,
  type ClientSession,
} from "@/lib/client-auth";
import { CouponField } from "@/components/cart/coupon-field";
import { useCartPricing } from "@/hooks/use-cart-pricing";
import { ApiError } from "@/lib/api/http-client";
import { cartLineHt, cartLineTtc, cartUnitTtc, useCartStore, type CartItem } from "@/lib/stores/cart-store";
import { trackRecoPurchase } from "@/lib/reco/events";
import { markCartOrdered, setCartCarrier, setCartContact } from "@/lib/cart-tracking";
import { cn } from "@/lib/utils";

type CheckoutForm = {
  /** Civilité: « M » (Monsieur), « Mme » (Madame) or « Autre ». */
  title: "M" | "Mme" | "Autre";
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  numberIdFiscale: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
  deliveryMethod: "standard" | "pickup";
  paymentMethod: "cash" | "bank" | "cheque" | "card" | "paypal" | "klarna" | "alma";
  notes: string;
};

type AddressKind = "livraison" | "facturation" | "mixte";

type CustomerAddress = {
  id: string;
  label: string;
  kind: AddressKind;
  firstName: string;
  lastName: string;
  company: string;
  phone: string;
  street: string;
  apartment: string;
  city: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

type CheckoutAddressForm = Omit<
  CustomerAddress,
  "id" | "createdAt" | "updatedAt"
>;

const DEFAULT_FORM: CheckoutForm = {
  title: "M",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  company: "",
  numberIdFiscale: "",
  address: "",
  city: "",
  postalCode: "",
  country: "France",
  deliveryMethod: "standard",
  paymentMethod: "card",
  notes: "",
};

const EMPTY_ADDRESS_FORM: CheckoutAddressForm = {
  label: "Mon adresse",
  kind: "mixte",
  firstName: "",
  lastName: "",
  company: "",
  phone: "",
  street: "",
  apartment: "",
  city: "",
  postalCode: "",
  country: "France",
  isDefault: false,
};

const countryOptions = countries
  .map((country) => ({
    code: country.cca2,
    name: country.translations.fra?.common ?? country.name.common,
  }))
  .filter((country) => country.code && country.name)
  .sort((a, b) => a.name.localeCompare(b.name, "fr"));

/** Matches a country name (or code) from the form to the ISO code shipping zones use. */
function countryCodeFromName(value: string | undefined | null) {
  const text = (value ?? "").trim().toLowerCase();
  if (!text) return "";
  if (/^[a-z]{2}$/.test(text)) return text.toUpperCase();
  return countryOptions.find((country) => country.name.toLowerCase() === text)?.code ?? "";
}

const ADDRESS_STORAGE_EVENT = "fgmc-account-addresses-change";

let cachedSession: ClientSession | null = null;
let cachedSessionKey = "";

function parsePrice(value: string): number {
  const parsed = Number.parseFloat(
    String(value).replace(/[^0-9.,-]/g, "").replace(",", "."),
  );
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatEuro(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function itemTotals(item: CartItem) {
  return {
    unitHt: parsePrice(item.price),
    unitTtc: cartUnitTtc(item),
    lineHt: cartLineHt(item),
    lineTtc: cartLineTtc(item),
  };
}

function getServerSessionSnapshot() {
  return null;
}

function getClientSessionSnapshot() {
  const nextSession = getClientSession();
  const nextKey = nextSession
    ? `${nextSession.token}:${JSON.stringify(nextSession.user)}`
    : "";

  if (nextKey === cachedSessionKey) {
    return cachedSession;
  }

  cachedSession = nextSession;
  cachedSessionKey = nextKey;
  return cachedSession;
}

function useClientSessionState() {
  return useSyncExternalStore(
    subscribeToClientSession,
    getClientSessionSnapshot,
    getServerSessionSnapshot,
  );
}

function buildInitialForm(session: ClientSession | null): CheckoutForm {
  return {
    ...DEFAULT_FORM,
    title: session?.user?.Titre === "Mme" || session?.user?.Titre === "Autre" ? session.user.Titre : "M",
    firstName: session?.user?.firstName ?? "",
    lastName: session?.user?.lastName ?? "",
    email: session?.user?.email ?? "",
    phone: session?.user?.phoneNumber ?? "",
    company: session?.user?.company ?? "",
    numberIdFiscale: session?.user?.numberIdFiscale ?? "",
  };
}

function getAddressStorageKey(session: ClientSession | null) {
  const identity =
    session?.user?.id ?? session?.user?.email ?? session?.token ?? "guest";
  return `fgmc-account-addresses:${identity}`;
}

function getAddressStorageSnapshot(key: string) {
  if (typeof window === "undefined") return "[]";
  return window.localStorage.getItem(key) ?? "[]";
}

function getServerAddressStorageSnapshot() {
  return "[]";
}

function subscribeAddressStorage(key: string, onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  const onStorage = (event: StorageEvent) => {
    if (event.key === key) onStoreChange();
  };
  const onCustomStorage = () => onStoreChange();

  window.addEventListener("storage", onStorage);
  window.addEventListener(ADDRESS_STORAGE_EVENT, onCustomStorage);

  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(ADDRESS_STORAGE_EVENT, onCustomStorage);
  };
}

function parseAddresses(raw: string): CustomerAddress[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCustomerAddress);
  } catch {
    return [];
  }
}

function writeAddresses(key: string, addresses: CustomerAddress[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(addresses));
  window.dispatchEvent(new Event(ADDRESS_STORAGE_EVENT));
}

function normalizeAddresses(addresses: CustomerAddress[]) {
  const defaultIndex = addresses.findIndex((address) => address.isDefault);
  if (defaultIndex >= 0) {
    return addresses.map((address, index) => ({
      ...address,
      isDefault: index === defaultIndex,
    }));
  }
  return addresses.map((address, index) => ({
    ...address,
    isDefault: index === 0,
  }));
}

function isCustomerAddress(value: unknown): value is CustomerAddress {
  if (!value || typeof value !== "object") return false;
  const address = value as Partial<CustomerAddress>;
  return (
    typeof address.id === "string" &&
    typeof address.label === "string" &&
    typeof address.kind === "string" &&
    typeof address.street === "string" &&
    typeof address.city === "string" &&
    typeof address.country === "string"
  );
}

function checkoutFormWithAddress(
  form: CheckoutForm,
  address: CustomerAddress,
): CheckoutForm {
  return {
    ...form,
    firstName: form.firstName.trim() || address.firstName,
    lastName: form.lastName.trim() || address.lastName,
    phone: form.phone.trim() || address.phone,
    company: form.company.trim() || address.company,
    address: [address.street, address.apartment].filter(Boolean).join(", "),
    city: address.city,
    postalCode: address.postalCode,
    country: address.country,
  };
}

function addressFormFromCheckout(
  form: CheckoutForm,
  isDefault: boolean,
): CheckoutAddressForm {
  return {
    ...EMPTY_ADDRESS_FORM,
    label: "Mon adresse",
    firstName: form.firstName,
    lastName: form.lastName,
    company: form.company,
    phone: form.phone,
    street: form.address,
    city: form.city,
    postalCode: form.postalCode,
    country: form.country || EMPTY_ADDRESS_FORM.country,
    isDefault,
  };
}

function addressFormFromAddress(address: CustomerAddress): CheckoutAddressForm {
  return {
    label: address.label,
    kind: address.kind,
    firstName: address.firstName,
    lastName: address.lastName,
    company: address.company,
    phone: address.phone,
    street: address.street,
    apartment: address.apartment,
    city: address.city,
    postalCode: address.postalCode,
    country: address.country,
    isDefault: address.isDefault,
  };
}

function cleanAddressForm(form: CheckoutAddressForm): CheckoutAddressForm {
  return {
    ...form,
    label: form.label.trim() || "Mon adresse",
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    company: form.company.trim(),
    phone: form.phone.trim(),
    street: form.street.trim(),
    apartment: form.apartment.trim(),
    city: form.city.trim(),
    postalCode: form.postalCode.trim(),
    country: form.country.trim() || EMPTY_ADDRESS_FORM.country,
  };
}

function createAddressId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function CheckoutClient() {
  const itemsByKey = useCartStore((state) => state.items);
  const items = useMemo(() => Object.values(itemsByKey), [itemsByKey]);
  const clearCart = useCartStore((state) => state.clear);
  // The server prices the cart: the amounts below are the ones the order will be charged.
  const pricing = useCartPricing();
  const session = useClientSessionState();
  // A saved login can be old: its token expired, or only the token was kept and not the customer's details.
  // Check it once, so the page never treats someone as signed in when the server would refuse them.
  const sessionToken = session?.token ?? "";
  const hasSessionUser = Boolean(session?.user);
  useEffect(() => {
    if (!sessionToken) return;
    let cancelled = false;
    getClientProfile(sessionToken)
      .then((profile) => {
        if (cancelled) return;
        // The details were missing: fill them in, so the form and the account card show who is signed in.
        if (!hasSessionUser) saveClientSession({ access_token: sessionToken, client: profile });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Expired or revoked: sign out here, which brings back « Connexion client ».
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) clearClientSession();
      });
    return () => {
      cancelled = true;
    };
  }, [sessionToken, hasSessionUser]);
  const [form, setForm] = useState<CheckoutForm>(() => buildInitialForm(null));
  const [hasTouchedForm, setHasTouchedForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  /** Set once PayPal has answered for an order paid from this page. */
  const [paypalDone, setPaypalDone] = useState<{ orderId: string; paid: boolean; pending: boolean; mode: "sandbox" | "live" } | null>(null);
  const [completedOrderId, setCompletedOrderId] = useState<string | null>(null);
  const [completedReference, setCompletedReference] = useState<string | null>(null);
  /** Set when the order is to be paid by cheque: what to write on it, kept once the cart is emptied. */
  const [chequeDue, setChequeDue] = useState<number | null>(null);
  const [bankDue, setBankDue] = useState<number | null>(null);
  const payParam = useSearchParams().get("pay");
  const requestedPayment = payParam === "klarna" || payParam === "alma" ? payParam : null;
  const [paymentPicked, setPaymentPicked] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [addressEditorMode, setAddressEditorMode] = useState<
    "create" | "edit" | null
  >(null);
  const [editingAddressId, setEditingAddressId] = useState("");
  const [addressForm, setAddressForm] = useState<CheckoutAddressForm>(
    EMPTY_ADDRESS_FORM,
  );
  const [addressError, setAddressError] = useState<string | null>(null);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);
  const [accountPassword, setAccountPassword] = useState("");
  const [accountCreationNotice, setAccountCreationNotice] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [stripeConfig, setStripeConfig] = useState<StripePublicConfig | null>(null);

  const [paypalConfig, setPaypalConfig] = useState<PayPalPublicConfig | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPayPalPublicConfig()
      .then((config) => {
        if (!cancelled) setPaypalConfig(config);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getStripePublicConfig()
      .then((config) => {
        if (!cancelled) setStripeConfig(config);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleForm = hasTouchedForm ? form : buildInitialForm(session);
  // Kept with the cart, to follow up if the visitor leaves before ordering.
  useEffect(() => {
    setCartContact({ name: `${visibleForm.firstName} ${visibleForm.lastName}`, email: visibleForm.email, phone: visibleForm.phone });
  }, [visibleForm.firstName, visibleForm.lastName, visibleForm.email, visibleForm.phone]);
  const addressStorageKey = getAddressStorageKey(session);
  const rawAddresses = useSyncExternalStore(
    (onStoreChange) => subscribeAddressStorage(addressStorageKey, onStoreChange),
    () => getAddressStorageSnapshot(addressStorageKey),
    getServerAddressStorageSnapshot,
  );
  const savedAddresses = useMemo(
    () => parseAddresses(rawAddresses),
    [rawAddresses],
  );

  useEffect(() => {
    if (!session?.token) return;
    let cancelled = false;
    void getClientAddresses(session.token)
      .then(({ data }) => {
        if (cancelled) return;
        const existingAddresses = parseAddresses(getAddressStorageSnapshot(addressStorageKey));
        const localById = new Map(existingAddresses.map((address) => [address.id, address]));
        const addresses: CustomerAddress[] = data.map((address, index) => {
          const local = localById.get(address.id);
          return {
            ...(local ?? EMPTY_ADDRESS_FORM),
            id: address.id,
            label: local?.label ?? "Mon adresse",
            kind: local?.kind ?? "mixte",
            firstName: local?.firstName ?? session.user?.firstName ?? "",
            lastName: local?.lastName ?? session.user?.lastName ?? "",
            company: local?.company ?? session.user?.company ?? "",
            phone: local?.phone ?? "",
            street: local?.street ?? address.street,
            apartment: local?.apartment ?? "",
            city: address.City,
            postalCode: address.zipCode,
            country: address.country,
            isDefault: local?.isDefault ?? index === 0,
            createdAt: local?.createdAt ?? address.createdAt ?? new Date().toISOString(),
            updatedAt: local?.updatedAt ?? address.createdAt ?? new Date().toISOString(),
          };
        });
        const normalized = normalizeAddresses(addresses);
        if (JSON.stringify(existingAddresses) !== JSON.stringify(normalized)) {
          writeAddresses(addressStorageKey, normalized);
        }
      })
      .catch((error) => {
        console.error("Unable to load saved customer addresses", error);
      });
    return () => {
      cancelled = true;
    };
  }, [addressStorageKey, session?.token, session?.user?.firstName, session?.user?.lastName, session?.user?.company]);
  const deliveryAddresses = useMemo(
    () =>
      session?.token
        ? savedAddresses.filter((address) => address.kind !== "facturation")
        : [],
    [savedAddresses, session?.token],
  );
  const selectedAddress =
    deliveryAddresses.find((address) => address.id === selectedAddressId) ??
    deliveryAddresses.find((address) => address.isDefault) ??
    deliveryAddresses[0] ??
    null;

  // Delivery options and prices come from the server, for this country and this cart.
  const shippingCountryCode = useMemo(
    () => countryCodeFromName(selectedAddress?.country ?? visibleForm.country),
    [selectedAddress?.country, visibleForm.country],
  );
  const quoteSubtotal = useMemo(
    () => roundMoney(items.reduce((sum, item) => sum + roundMoney(itemTotals(item).lineTtc), 0)),
    [items],
  );
  /** GLS adds a supplement for islands and mountain areas, which depends on the postcode. */
  const shippingPostcode = (selectedAddress?.postalCode ?? visibleForm.postalCode ?? "").replace(/\s+/g, "").slice(0, 12);
  const quoteKey = useMemo(
    () => `${shippingCountryCode}|${shippingPostcode}|${quoteSubtotal}|${items.map((item) => `${item.productId}:${item.qty}`).join(",")}`,
    [items, quoteSubtotal, shippingCountryCode, shippingPostcode],
  );
  const [quoteState, setQuoteState] = useState<{ key: string; quote: ShippingQuote | null } | null>(null);
  const [chosenCarrierId, setChosenCarrierId] = useState("");
  const [glsRelay, setGlsRelay] = useState<GlsRelay | null>(null);
  const [glsMobile, setGlsMobile] = useState("");
  const [colissimoRelay, setColissimoRelay] = useState<ColissimoRelay | null>(null);
  const [colissimoDoorCodes, setColissimoDoorCodes] = useState({ code1: "", code2: "" });
  const [colissimoPhoneRequired, setColissimoPhoneRequired] = useState(false);
  /** How many steps the customer has confirmed, in order: a confirmed step folds into a summary, the next one opens. */
  const [doneUpTo, setDoneUpTo] = useState(0);
  const [stepError, setStepError] = useState<{ step: number; message: string; fromPay?: boolean } | null>(null);

  useEffect(() => {
    if (!shippingCountryCode || items.length === 0) return;
    let cancelled = false;
    getShippingQuote({
      countryCode: shippingCountryCode,
      postcode: shippingPostcode,
      subtotal: quoteSubtotal,
      items: items.map((item) => ({ productId: item.productId, quantity: item.qty })),
    })
      .then((quote) => {
        if (!cancelled) setQuoteState({ key: quoteKey, quote });
      })
      .catch(() => {
        // Quote unavailable: checkout does not block the order; shipping stays « à confirmer ».
        if (!cancelled) setQuoteState({ key: quoteKey, quote: null });
      });
    return () => {
      cancelled = true;
    };
  }, [items, quoteKey, quoteSubtotal, shippingCountryCode, shippingPostcode]);

  const quote = quoteState?.quote ?? null;
  const quoteLoading = Boolean(shippingCountryCode) && items.length > 0 && quoteState?.key !== quoteKey;
  /** Once a carrier exists, prices come from the server rather than the flat rate. */
  const carrierMode = Boolean(quote?.configured);
  // Preselected: a delivery, never the store pickup, and a paid one when there is one.
  const deliveries = quote?.options.filter((option) => !option.isPickup) ?? [];
  const preferred = deliveries.filter((option) => !option.free);
  const candidates = preferred.length > 0 ? preferred : deliveries;
  const chosenOption = carrierMode
    ? (quote?.options.find((option) => option.carrierId === chosenCarrierId) ??
      candidates.find((option) => option.carrierId === quote?.defaultCarrierId) ??
      candidates[0] ??
      null)
    : null;
  useEffect(() => {
    setCartCarrier(chosenOption?.name);
  }, [chosenOption?.name]);

  const totals = useMemo(() => {
    const productsTtc = items.reduce(
      (sum, item) => sum + itemTotals(item).lineTtc,
      0,
    );
    const productsHt = items.reduce(
      (sum, item) => sum + itemTotals(item).lineHt,
      0,
    );
    // The server's answer for the promo code: what it takes off, and whether it makes delivery free.
    const discount = items.length > 0 ? Math.min(pricing.quote?.discount ?? 0, productsTtc) : 0;
    const freeShipping = Boolean(pricing.quote?.freeShipping);
    // Only a real carrier quote is ever charged: no flat rate.
    const shipping = items.length > 0 && carrierMode && !freeShipping ? (chosenOption?.total ?? 0) : 0;

    return {
      productsHt,
      productsTtc,
      discount,
      freeShipping,
      shipping,
      subtotalTtc: items.length > 0 ? productsTtc - discount + shipping : 0,
    };
  }, [items, carrierMode, chosenOption?.total, pricing.quote]);
  /** Standard delivery without a carrier quote: the price is not known yet. */
  const shippingPending = items.length > 0 && !carrierMode && !pricing.quote?.freeShipping && visibleForm.deliveryMethod === "standard";

  function updateField<K extends keyof CheckoutForm>(
    key: K,
    value: CheckoutForm[K],
  ) {
    setHasTouchedForm(true);
    setSubmitError(null);
    setForm((current) => ({
      ...(hasTouchedForm ? current : buildInitialForm(session)),
      [key]: value,
    }));
  }

  async function handleClientLogin() {
    const email = loginEmail.trim() || visibleForm.email.trim();
    if (!email || !loginPassword) {
      setLoginError("Saisissez votre adresse e-mail et votre mot de passe.");
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const response = await loginClient({ email, password: loginPassword });
      saveClientSession(response);
      setHasTouchedForm(false);
      setLoginPassword("");
      setShowLoginForm(false);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Connexion impossible.");
    } finally {
      setIsLoggingIn(false);
    }
  }

  function handleSelectAddress(addressId: string) {
    setSelectedAddressId(addressId);
    setSubmitError(null);
  }

  function persistAddresses(nextAddresses: CustomerAddress[]) {
    writeAddresses(addressStorageKey, normalizeAddresses(nextAddresses));
  }

  function startCreateAddress() {
    setAddressForm(
      addressFormFromCheckout(visibleForm, savedAddresses.length === 0),
    );
    setAddressEditorMode("create");
    setEditingAddressId("");
    setAddressError(null);
    setSubmitError(null);
  }

  function startEditAddress(address: CustomerAddress) {
    setAddressForm(addressFormFromAddress(address));
    setAddressEditorMode("edit");
    setEditingAddressId(address.id);
    setAddressError(null);
    setSubmitError(null);
  }

  function cancelAddressEditor() {
    setAddressEditorMode(null);
    setEditingAddressId("");
    setAddressError(null);
  }

  function updateAddressField<K extends keyof CheckoutAddressForm>(
    key: K,
    value: CheckoutAddressForm[K],
  ) {
    setAddressForm((current) => ({ ...current, [key]: value }));
    setAddressError(null);
  }

  async function handleAddressSubmit() {
    const cleanForm = cleanAddressForm(addressForm);

    if (!cleanForm.firstName || !cleanForm.lastName) {
      setAddressError("Le prenom et le nom sont obligatoires.");
      return;
    }

    if (!cleanForm.street || !cleanForm.city || !cleanForm.country) {
      setAddressError("L'adresse, la ville et le pays sont obligatoires.");
      return;
    }

    const now = new Date().toISOString();
    setIsSavingAddress(true);
    setAddressError(null);
    try {
      const apiFields = {
        country: cleanForm.country,
        street: [cleanForm.street, cleanForm.apartment].filter(Boolean).join(", "),
        City: cleanForm.city,
        state: cleanForm.city || cleanForm.country,
        zipCode: cleanForm.postalCode || "-",
      };

      const saved = session?.token
        ? addressEditorMode === "edit" && editingAddressId
          ? await updateClientAddress(session.token, editingAddressId, apiFields)
          : await createClientAddress(session.token, apiFields)
        : null;

      if (addressEditorMode === "edit" && editingAddressId) {
        persistAddresses(
          savedAddresses.map((address) =>
            address.id === editingAddressId
              ? { ...address, ...cleanForm, id: saved?.id ?? editingAddressId, updatedAt: now }
              : cleanForm.isDefault
                ? { ...address, isDefault: false }
                : address,
          ),
        );
        setSelectedAddressId(editingAddressId);
      } else {
        const nextAddress: CustomerAddress = {
          id: saved?.id ?? createAddressId(),
          ...cleanForm,
          street: saved ? cleanForm.street : cleanForm.street,
          isDefault: cleanForm.isDefault || savedAddresses.length === 0,
          createdAt: now,
          updatedAt: now,
        };

        persistAddresses(
          nextAddress.isDefault
            ? savedAddresses
                .map((address) => ({ ...address, isDefault: false }))
                .concat(nextAddress)
            : savedAddresses.concat(nextAddress),
        );
        setSelectedAddressId(nextAddress.id);
      }

      setAddressEditorMode(null);
      setEditingAddressId("");
      setAddressError(null);
    } catch (error) {
      setAddressError(error instanceof Error ? error.message : "Impossible d'enregistrer l'adresse.");
    } finally {
      setIsSavingAddress(false);
    }
  }

  function handleDeleteAddress(addressId: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Supprimer cette adresse ?")
    ) {
      return;
    }

    if (session?.token) {
      void deleteClientAddress(session.token, addressId).catch((error) => {
        setAddressError(error instanceof Error ? error.message : "Impossible de supprimer l'adresse.");
      });
    }
    persistAddresses(savedAddresses.filter((address) => address.id !== addressId));

    if (selectedAddressId === addressId) {
      setSelectedAddressId("");
    }

    if (editingAddressId === addressId) {
      cancelAddressEditor();
    }

    setSubmitError(null);
  }

  /** Payment on delivery is no longer offered. Card is the default when online payment is on, bank transfer otherwise. */
  // Alma only finances orders between 50 € and 5 000 €.
  const almaOffered = Boolean(stripeConfig?.enabled && stripeConfig.alma && totals.subtotalTtc >= 50 && totals.subtotalTtc <= 5000);
  const klarnaOffered = Boolean(stripeConfig?.enabled && stripeConfig.klarna);
  const onlineChoices = [
    ...(stripeConfig?.enabled ? (["card"] as const) : []),
    ...(klarnaOffered ? (["klarna"] as const) : []),
    ...(almaOffered ? (["alma"] as const) : []),
    ...(paypalConfig?.enabled ? (["paypal"] as const) : []),
  ];
  // A product page's "Payer avec …" button arrives as ?pay=, and counts until the customer picks another way here.
  const wantedMethod = paymentPicked ? visibleForm.paymentMethod : (requestedPayment ?? visibleForm.paymentMethod);
  const paymentChoice: CheckoutForm["paymentMethod"] =
    wantedMethod === "bank" || wantedMethod === "cheque"
      ? wantedMethod
      : (onlineChoices.find((choice) => choice === wantedMethod) ?? onlineChoices[0] ?? "bank");

  const stepStatus = (step: number): "done" | "open" | "locked" => (step <= doneUpTo ? "done" : step === doneUpTo + 1 ? "open" : "locked");

  /** What must be right before a step can be confirmed; the same rules as the order, asked one step at a time. */
  const phoneField = useRef<PhoneFieldHandle>(null);

  function validateStep(step: number): string | null {
    if (step === 1) {
      if (!visibleForm.firstName.trim() || !visibleForm.lastName.trim()) return "Indiquez votre prénom et votre nom.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(visibleForm.email.trim())) return "Indiquez une adresse e-mail valide.";
      if (!visibleForm.phone.trim()) {
        phoneField.current?.validate();
        return "Indiquez votre numéro de téléphone.";
      }
      if (phoneField.current?.validate()) return "Corrigez votre numéro de téléphone.";
      if (!session?.token && accountPassword.length < 6) return "Choisissez un mot de passe d’au moins 6 caractères pour créer votre compte.";
      return null;
    }
    if (step === 2) {
      if (addressEditorMode) return "Enregistrez ou annulez l’adresse en cours de modification.";
      if (deliveryAddresses.length > 0) return selectedAddress ? null : "Choisissez une adresse de livraison.";
      if (!visibleForm.address.trim() || !visibleForm.postalCode.trim() || !visibleForm.city.trim()) return "Complétez votre adresse : rue, code postal et ville.";
      return null;
    }
    if (step === 3) {
      if (carrierMode) {
        if (quoteLoading) return "Le calcul des frais de livraison est en cours. Réessayez dans un instant.";
        if (!chosenOption) return quote?.options.length ? "Choisissez un mode de livraison." : "Aucun mode de livraison n’est disponible pour cette commande. Vérifiez votre adresse.";
        if (chosenOption.glsType === "RELAY" && !glsRelay) return "Choisissez un point relais GLS pour cette livraison.";
        if ((chosenOption.glsType === "RELAY" || chosenOption.glsType === "FLEX") && !/^\+?[0-9 ().-]{6,20}$/.test(glsMobile.trim())) return "Indiquez un numéro de mobile valide : GLS vous envoie un SMS pour cette livraison.";
        if (chosenOption.colissimoType === "RELAY" && !colissimoRelay) return "Choisissez un point de retrait Colissimo pour cette livraison.";
        if (chosenOption.colissimoType === "RELAY" && (glsMobile.trim() || colissimoPhoneRequired) && !/^\+?[0-9 ().-]{6,20}$/.test(glsMobile.trim())) {
          return colissimoPhoneRequired ? "Indiquez un numéro de mobile valide : Colissimo l’utilise pour vous prévenir de l’arrivée du colis." : "Le numéro de mobile n’est pas valide : corrigez-le ou laissez le champ vide.";
        }
      }
      return null;
    }
    return null;
  }

  function continueFrom(step: number) {
    const problem = validateStep(step);
    if (problem) {
      setStepError({ step, message: problem });
      return;
    }
    setStepError(null);
    setDoneUpTo(step);
  }

  /** Reopens a confirmed step. The ones after it are asked again, since they can depend on it (the address decides the carriers). */
  function editStep(step: number) {
    setStepError(null);
    setDoneUpTo(step - 1);
  }

  const summaryOf = (step: number) => {
    if (step === 1) {
      const person = `${visibleForm.firstName} ${visibleForm.lastName}`.trim();
      return [person ? `${{ M: "M.", Mme: "Mme", Autre: "" }[visibleForm.title]} ${person}`.trim() : "", visibleForm.email].filter(Boolean).join(" · ");
    }
    if (step === 2) {
      return selectedAddress
        ? [selectedAddress.street, `${selectedAddress.postalCode} ${selectedAddress.city}`.trim()].filter(Boolean).join(", ")
        : [visibleForm.address, `${visibleForm.postalCode} ${visibleForm.city}`.trim()].filter(Boolean).join(", ");
    }
    if (step === 3) {
      if (carrierMode && chosenOption) {
        const place = chosenOption.colissimoType === "RELAY" ? colissimoRelay?.name : chosenOption.glsType === "RELAY" ? glsRelay?.name : "";
        return [chosenOption.name, place, chosenOption.free ? "Gratuit" : formatEuro(chosenOption.total)].filter(Boolean).join(" · ");
      }
      return visibleForm.deliveryMethod === "pickup" ? "Retrait magasin · Gratuit" : "Livraison standard · tarif à confirmer";
    }
    return "";
  };

  /** Everything that can be checked at once. Says what is missing and returns false. */
  function readyToOrder(): boolean {
    if (items.length === 0) return false;
    if (doneUpTo < 3) {
      const first = [1, 2, 3].find((step) => step > doneUpTo) ?? 1;
      setStepError({ step: first, message: "Validez cette étape avant de passer au paiement.", fromPay: true });
      // The customer pressed the button far from the unfinished step: take them to it.
      window.requestAnimationFrame(() => {
        const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById(`checkout-error-${first}`)?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
      });
      return false;
    }

    const currentForm = selectedAddress
      ? checkoutFormWithAddress(visibleForm, selectedAddress)
      : visibleForm;
    if (carrierMode && (quoteLoading || !chosenOption)) {
      setSubmitError(
        quoteLoading
          ? "Le calcul des frais de livraison est en cours. Réessayez dans un instant."
          : "Aucun mode de livraison n'est disponible pour cette commande. Vérifiez votre adresse.",
      );
      return false;
    }
    // A GLS carrier needs what only the customer can give: a relay point, and a mobile number for the text message.
    if (carrierMode && chosenOption?.glsType === "RELAY" && !glsRelay) {
      setSubmitError("Choisissez un point relais GLS pour cette livraison.");
      return false;
    }
    if (carrierMode && (chosenOption?.glsType === "RELAY" || chosenOption?.glsType === "FLEX") && !/^\+?[0-9 ().-]{6,20}$/.test(glsMobile.trim())) {
      setSubmitError("Indiquez un numéro de mobile valide : GLS vous envoie un SMS pour cette livraison.");
      return false;
    }
    if (carrierMode && chosenOption?.colissimoType === "RELAY" && !colissimoRelay) {
      setSubmitError("Choisissez un point de retrait Colissimo pour cette livraison.");
      return false;
    }
    if (carrierMode && chosenOption?.colissimoType === "RELAY" && (glsMobile.trim() || colissimoPhoneRequired) && !/^\+?[0-9 ().-]{6,20}$/.test(glsMobile.trim())) {
      setSubmitError(colissimoPhoneRequired ? "Indiquez un numéro de mobile valide : Colissimo l’utilise pour vous prévenir de l’arrivée du colis." : "Le numéro de mobile n’est pas valide : corrigez-le ou laissez le champ vide.");
      return false;
    }
    if (pricing.blocking) {
      setSubmitError(
        pricing.issues.length > 0
          ? pricing.issues.map((issue) => issue.message).join(" ")
          : "Les prix de votre panier sont en cours de vérification. Réessayez dans un instant.",
      );
      return false;
    }
    return true;
  }

  /** Saves the order (creating the account first when signed out). Returns null, with the reason on screen, if it cannot. */
  async function placeOrder() {
    const currentForm = selectedAddress
      ? checkoutFormWithAddress(visibleForm, selectedAddress)
      : visibleForm;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const viaStripe = paymentChoice === "card" || paymentChoice === "klarna" || paymentChoice === "alma";
      const payOnline = viaStripe || paymentChoice === "paypal";
      const payload = {
        ...buildOrderTotalsPayload(items, totals, pricing.quote?.couponCode),
        paymentMethod: payOnline ? ("En_ligne" as const) : ("COD" as const),
        paymentType: paymentChoice === "paypal" ? PAYMENT_LABELS.paypal : paymentChoice === "klarna" ? PAYMENT_LABELS.klarna : paymentChoice === "alma" ? PAYMENT_LABELS.alma : payOnline ? PAYMENT_LABELS.card : paymentChoice === "bank" ? PAYMENT_LABELS.bank : paymentChoice === "cheque" ? PAYMENT_LABELS.cheque : PAYMENT_LABELS.cash,
        ...(carrierMode && chosenOption
          ? {
              shipping: {
                carrierId: chosenOption.carrierId,
                countryCode: shippingCountryCode,
                postcode: shippingPostcode,
                ...(chosenOption.glsType === "RELAY" && glsRelay ? { relayId: glsRelay.id } : {}),
                ...(chosenOption.glsType === "RELAY" || chosenOption.glsType === "FLEX" ? { mobile: glsMobile.trim() } : {}),
                ...(chosenOption.colissimoType === "RELAY" && colissimoRelay ? { relayId: colissimoRelay.id, relayName: colissimoRelay.name, relayStreet: colissimoRelay.street, relayZip: colissimoRelay.zip, relayCity: colissimoRelay.city, relayCountry: colissimoRelay.country, relayType: colissimoRelay.pointType } : {}),
                ...(chosenOption.colissimoType === "RELAY" && glsMobile.trim() ? { mobile: glsMobile.trim() } : {}),
                ...(chosenOption.colissimoType && chosenOption.colissimoType !== "RELAY" && colissimoDoorCodes.code1.trim() ? { doorCode1: colissimoDoorCodes.code1.trim() } : {}),
                ...(chosenOption.colissimoType && chosenOption.colissimoType !== "RELAY" && colissimoDoorCodes.code2.trim() ? { doorCode2: colissimoDoorCodes.code2.trim() } : {}),
              },
            }
          : {}),
      };
      // Orders belong to an account. Signed out, the account is created now, from this very form, and the order goes on it.
      let token = session?.token ?? "";
      let savedAddressId: string | undefined = selectedAddress?.id;
      if (!token) {
        try {
          const clientSession = await signupClient({
            Titre: currentForm.title,
            email: currentForm.email.trim(),
            password: accountPassword,
            firstName: currentForm.firstName.trim(),
            lastName: currentForm.lastName.trim(),
            phoneNumber: currentForm.phone.trim() || null,
            company: currentForm.company.trim() || null,
            numberIdFiscale: currentForm.numberIdFiscale.trim() || null,
          });
          token = saveClientSession(clientSession).token;
          savedAddressId = undefined;
          setAccountCreationNotice("Votre compte a été créé et vous êtes connecté.");
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            setStepError({ step: 1, message: "Un compte existe déjà avec cette adresse e-mail. Connectez-vous avec « Déjà client ? » ci-dessus, ou utilisez « Mot de passe oublié »." });
            setShowLoginForm(true);
            setLoginEmail(currentForm.email.trim());
            return null;
          }
          throw error;
        }
      }
      const order = await createAuthenticatedCheckoutOrder(token, currentForm, payload, savedAddressId);

      // Order confirmed: fire-and-forget PURCHASE for attributed products.
      trackRecoPurchase(items.map((item) => item.productId));
      return order;
    } catch (error) {
      // 409: the prices moved. 422: a product can no longer be bought. Either way, show the real cart again.
      if (error instanceof ApiError && (error.status === 409 || error.status === 422)) pricing.refresh();
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Impossible de confirmer la commande. Reessayez dans un instant.",
      );
      return null;
    } finally {
      setIsSubmitting(false);
    }
  }

  /** The order is saved: the cart has done its job. */
  function closeCart(orderId: string) {
    markCartOrdered(orderId);
    clearCart();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // PayPal has its own buttons, which save the order themselves.
    if (paymentChoice === "paypal" || !readyToOrder()) return;
    const order = await placeOrder();
    if (!order) return;

    const viaStripe = paymentChoice === "card" || paymentChoice === "klarna" || paymentChoice === "alma";
    if (viaStripe && stripeConfig?.enabled) {
      try {
        const { url } = await createStripeCheckoutSession(order.id);
        setIsRedirecting(true);
        closeCart(order.id);
        window.location.assign(url);
        return;
      } catch (error) {
        setPaymentNotice(
          `Votre commande est enregistrée, mais le paiement en ligne n'a pas pu démarrer (${
            error instanceof Error ? error.message : "erreur inconnue"
          }). Nous vous contacterons pour finaliser le règlement.`,
        );
      }
    }

    if (paymentChoice === "cheque") setChequeDue(totals.subtotalTtc);
    if (paymentChoice === "bank") setBankDue(totals.subtotalTtc);
    setCompletedOrderId(order.id);
    setCompletedReference(order.reference ?? null);
    closeCart(order.id);
    keepOrderInAddress(order.id);
  }

  if (paypalDone) {
    return <PayPalPayment orderId={paypalDone.orderId} initialResult={paypalDone} />;
  }

  if (completedOrderId) {
    return (
      <OrderConfirmation orderId={completedOrderId} reference={completedReference ?? completedOrderId} chequeDue={chequeDue} bankDue={bankDue}>
        {paymentNotice ? (
          <p role="alert" className="text-sm leading-6 text-destructive">
            {paymentNotice}
          </p>
        ) : null}
        {accountCreationNotice ? (
          <p className="text-sm leading-6 text-[#5b6b8a]">
            {accountCreationNotice}
          </p>
        ) : null}
      </OrderConfirmation>
    );
  }

  const progress = Math.round((Math.min(doneUpTo, 3) / 3) * 100);
  const progressLabel =
    doneUpTo >= 3
      ? "Dernière étape : le paiement"
      : `Étape ${doneUpTo + 1} sur 4 : ${["vos coordonnées", "l’adresse", "la livraison"][doneUpTo]}`;

  if (items.length === 0) {
    return (
      <main className="bg-[#f2f5fa] px-4 py-10 text-[#0f1f45]">
        <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-dashed border-[#b4c2dc] bg-white px-6 py-12 text-center">
          <div className="grid size-14 place-items-center rounded-full bg-[#0f1f45] text-[#ffd23f]">
            <ShoppingCart className="size-6" />
          </div>
          <h1 className="mt-4! text-lg! font-semibold!">
            Votre panier est vide
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Ajoutez des produits avant de passer à la caisse.
          </p>
          <Button asChild className="mt-6 h-11 rounded-full bg-[#153675] px-6 text-white hover:bg-[#0f1f45]">
            <Link href="/">Continuer mes achats</Link>
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main
      className="min-h-[calc(100dvh-5rem)] bg-[var(--co-linen)] text-[var(--co-ink)]"
      style={
        {
          "--co-ink": "#0f1f45",
          "--co-royal": "#153675",
          "--co-thread": "#d6202e",
          "--co-linen": "#f2f5fa",
          "--co-seam": "#b4c2dc",
          "--co-line": "#d5deee",
          "--co-muted": "#5b6b8a",
        } as React.CSSProperties
      }>
      <header className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pt-6 sm:px-6 lg:pt-8">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl! font-semibold! leading-none! tracking-tight">Finaliser la commande</h1>
          <p className="text-sm text-[var(--co-muted)]" aria-live="polite">
            {progressLabel}
          </p>
        </div>
        <OrderSteps current={1} />
        {/* The red thread is stitched further with every confirmed step. */}
        <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-[var(--co-line)]">
          <div className="h-full rounded-full bg-[var(--co-thread)] transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${progress}%` }} />
        </div>
      </header>
      <form
        onSubmit={handleSubmit}
        className="mx-auto grid w-full max-w-[1120px] gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-8">
        <section className="min-w-0 space-y-3">
          {!session ? (
            <>
              <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-[var(--co-seam)] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <LockKeyhole className="mt-0.5 size-5 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">Déjà client ?</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Connectez-vous pour remplir vos informations. Sinon, votre compte est créé avec cette commande.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0 rounded-full"
                  onClick={() => {
                    setShowLoginForm((open) => !open);
                    setLoginEmail(visibleForm.email);
                    setLoginError(null);
                  }}>
                  {showLoginForm ? "Fermer" : "Connexion client"}
                </Button>
              </div>
              {showLoginForm ? (
                <div
                  className="grid gap-4 rounded-2xl border border-[var(--co-line)] bg-white p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                  onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleClientLogin();
                    }
                  }}>
                  <TextField id="checkout-login-email" label="Adresse e-mail" type="email" value={loginEmail} onChange={setLoginEmail} autoComplete="email" icon={Mail} required />
                  <TextField id="checkout-login-password" label="Mot de passe" type="password" value={loginPassword} onChange={setLoginPassword} autoComplete="current-password" icon={LockKeyhole} required />
                  <Button type="button" onClick={() => void handleClientLogin()} disabled={isLoggingIn}>
                    {isLoggingIn ? "Connexion..." : "Se connecter"}
                  </Button>
                  {loginError ? (
                    <p role="alert" className="text-sm text-destructive sm:col-span-3">
                      {loginError}
                    </p>
                  ) : null}
                  <Link href="/forgot-password" className="text-sm font-medium text-[#153675] underline underline-offset-4 sm:col-span-3">
                    Mot de passe oublié ?
                  </Link>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--co-line)] bg-white px-4 py-3">
              <div className="grid size-9 place-items-center rounded-full bg-[var(--co-ink)] text-[#ffd23f]">
                <User className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {session.user?.firstName || session.user?.lastName
                    ? `${session.user?.firstName ?? ""} ${
                        session.user?.lastName ?? ""
                      }`.trim()
                    : "Compte client"}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {session.user?.email}
                </p>
              </div>
              {/* Not the right account, or a login that is stuck: sign out here to log in again. */}
              <button
                type="button"
                onClick={clearClientSession}
                className="shrink-0 cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-[#153675] underline underline-offset-4 hover:bg-[#eef2f9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#153675]">
                Changer de compte
              </button>
            </div>
          )}

          <div className="divide-y divide-dashed divide-[var(--co-seam)] overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_var(--co-line),0_24px_48px_-36px_rgba(15,31,69,0.55)]">
          <CheckoutPanel
            step={1}
            icon={User}
            title="Vos coordonnées"
            description="Nous les utilisons pour vous joindre au sujet de la commande."
            status={stepStatus(1)}
            summary={summaryOf(1)}
            error={stepError?.step === 1 ? stepError.message : null}
            onEdit={() => editStep(1)}
            onContinue={() => continueFrom(1)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <TitleChoice value={visibleForm.title} onChange={(title) => updateField("title", title)} />
              </div>
              <TextField
                id="checkout-first-name"
                label="Prénom"
                value={visibleForm.firstName}
                onChange={(value) => updateField("firstName", value)}
                autoComplete="given-name"
                required
              />
              <TextField
                id="checkout-last-name"
                label="Nom"
                value={visibleForm.lastName}
                onChange={(value) => updateField("lastName", value)}
                autoComplete="family-name"
                required
              />
              <TextField
                id="checkout-email"
                label="Adresse e-mail"
                type="email"
                value={visibleForm.email}
                onChange={(value) => updateField("email", value)}
                autoComplete="email"
                icon={Mail}
                required
              />
              <div className="space-y-2">
                <Label htmlFor="checkout-phone">
                  Téléphone<span className="text-destructive">*</span>
                </Label>
                <PhoneField ref={phoneField} id="checkout-phone" value={visibleForm.phone} onChange={(value) => updateField("phone", value)} />
              </div>
              <TextField
                id="checkout-client-company"
                label="Société"
                value={visibleForm.company}
                onChange={(value) => updateField("company", value)}
                autoComplete="organization"
                icon={Building2}
              />
              <TextField
                id="checkout-client-tax-id"
                label="Matricule fiscal"
                value={visibleForm.numberIdFiscale}
                onChange={(value) => updateField("numberIdFiscale", value)}
                icon={Fingerprint}
              />
              {!session?.token ? (
                <TextField
                  id="checkout-account-password"
                  label="Mot de passe de votre compte"
                  type="password"
                  value={accountPassword}
                  onChange={setAccountPassword}
                  autoComplete="new-password"
                  icon={LockKeyhole}
                  minLength={6}
                  required
                />
              ) : null}
            </div>
          </CheckoutPanel>

          <CheckoutPanel
            step={2}
            icon={MapPin}
            title="Adresse de livraison"
            description="Où devons-nous livrer votre commande ?"
            status={stepStatus(2)}
            summary={summaryOf(2)}
            error={stepError?.step === 2 ? stepError.message : null}
            onEdit={() => editStep(2)}
            onContinue={() => continueFrom(2)}>
            {addressEditorMode ? null : deliveryAddresses.length > 0 ? (
              <SavedAddressPicker
                addresses={deliveryAddresses}
                selectedAddressId={selectedAddress?.id ?? ""}
                onSelect={handleSelectAddress}
                onCreate={startCreateAddress}
                onEdit={startEditAddress}
                onDelete={handleDeleteAddress}
              />
            ) : (
              <ManualAddressFields
                form={visibleForm}
                onFieldChange={updateField}
                onCreateAddress={startCreateAddress}
                showAddressBookActions={Boolean(session?.token)}
              />
            )}
            {addressEditorMode ? (
              <CheckoutAddressEditor
                mode={addressEditorMode}
                form={addressForm}
                error={addressError}
                saving={isSavingAddress}
                onFieldChange={updateAddressField}
                onSave={handleAddressSubmit}
                onCancel={cancelAddressEditor}
              />
            ) : null}
          </CheckoutPanel>

          <CheckoutPanel
            step={3}
            icon={Truck}
            title="Livraison"
            description="Comment souhaitez-vous recevoir vos articles ?"
            status={stepStatus(3)}
            summary={summaryOf(3)}
            error={stepError?.step === 3 ? stepError.message : null}
            onEdit={() => editStep(3)}
            onContinue={() => continueFrom(3)}>
            {carrierMode && quote ? (
              !quote.countryServed ? (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm leading-6 text-destructive">
                  Nous ne livrons pas encore dans ce pays. Choisissez une autre adresse de livraison, ou contactez-nous.
                </p>
              ) : quote.options.length === 0 ? (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm leading-6 text-destructive">
                  Aucun mode de livraison n&apos;est disponible pour cette commande. Contactez-nous pour organiser l&apos;envoi.
                </p>
              ) : (
                <>
                  <TicketChoices
                    legend="Mode de livraison"
                    name="checkout-carrier"
                    value={chosenOption?.carrierId ?? ""}
                    onChange={(value) => {
                      setChosenCarrierId(value);
                      setGlsRelay(null); // a relay point belongs to the carrier it was chosen for
                      setColissimoRelay(null);
                    }}
                    options={quote.options.map((option) => ({
                      value: option.carrierId,
                      label: option.name,
                      hint: [option.transitTime, option.isPickup ? "Retrait sur place" : null, option.handlingFee > 0 ? "frais de manutention inclus" : null]
                        .filter(Boolean)
                        .join(" · ") || "À l'adresse indiquée",
                      icon: option.isPickup ? Store : Truck,
                      image: option.logoUrl ? getImageUrl(option.logoUrl) : undefined,
                      aside: option.free ? "Gratuit" : formatEuro(option.total),
                    }))}
                  />
                  {chosenOption?.glsType === "RELAY" || chosenOption?.glsType === "FLEX" ? (
                    <GlsDelivery
                      key={chosenOption.carrierId}
                      glsType={chosenOption.glsType}
                      country={shippingCountryCode}
                      defaultZip={(selectedAddress?.postalCode ?? visibleForm.postalCode) || ""}
                      defaultCity={(selectedAddress?.city ?? visibleForm.city) || ""}
                      defaultStreet={(selectedAddress?.street ?? visibleForm.address) || ""}
                      relay={glsRelay}
                      onRelay={setGlsRelay}
                      mobile={glsMobile}
                      onMobile={setGlsMobile}
                    />
                  ) : null}
                  {chosenOption?.colissimoType ? (
                    <ColissimoDelivery
                      key={chosenOption.carrierId}
                      type={chosenOption.colissimoType as "HOME" | "HOME_SIGN" | "RELAY"}
                      country={shippingCountryCode}
                      defaultZip={(selectedAddress?.postalCode ?? visibleForm.postalCode) || ""}
                      defaultCity={(selectedAddress?.city ?? visibleForm.city) || ""}
                      defaultStreet={(selectedAddress?.street ?? visibleForm.address) || ""}
                      relay={colissimoRelay}
                      onRelay={setColissimoRelay}
                      mobile={glsMobile}
                      onMobile={setGlsMobile}
                      defaultMobile={(selectedAddress?.phone?.trim() || visibleForm.phone) ?? ""}
                      doorCodes={colissimoDoorCodes}
                      onDoorCodes={setColissimoDoorCodes}
                      onPhoneRequired={setColissimoPhoneRequired}
                    />
                  ) : null}
                  {chosenOption?.colissimoType ? <ColissimoDeliveryDate zip={(selectedAddress?.postalCode ?? visibleForm.postalCode) || ""} country={shippingCountryCode} /> : null}
                  {quote.freeShippingRemaining ? (
                    <p className="mb-2! text-sm! text-muted-foreground">
                      Plus que <strong className="text-foreground">{formatEuro(quote.freeShippingRemaining)}</strong> d&apos;achats pour la livraison gratuite.
                    </p>
                  ) : null}
                </>
              )
            ) : quoteLoading && quoteState === null ? (
              <p className="text-sm text-muted-foreground" aria-live="polite">Calcul des frais de livraison…</p>
            ) : (
              <TicketChoices
                legend="Mode de livraison"
                name="checkout-delivery"
                value={visibleForm.deliveryMethod}
                onChange={(value) =>
                  updateField("deliveryMethod", value as CheckoutForm["deliveryMethod"])
                }
                options={[
                  { value: "standard", label: "Livraison standard", hint: "À l'adresse indiquée", icon: Truck, aside: "À confirmer" },
                  { value: "pickup", label: "Retrait magasin", hint: "Vous venez récupérer la commande", icon: Store, aside: "Gratuit" },
                ]}
              />
            )}

            <div className="space-y-2">
              <Label htmlFor="checkout-notes">Instructions pour la livraison</Label>
              <textarea
                id="checkout-notes"
                value={visibleForm.notes}
                onChange={(event) => updateField("notes", event.target.value)}
                rows={3}
                className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-3 text-sm outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </div>
          </CheckoutPanel>

          <CheckoutPanel
            step={4}
            icon={CreditCard}
            title="Paiement"
            description="Réglez en ligne maintenant ou à la réception."
            status={stepStatus(4)}
            summary=""
            error={stepError?.step === 4 ? stepError.message : null}>
            <PaymentChoices
              name="checkout-payment"
              value={paymentChoice}
              onChange={(value) => {
                setPaymentPicked(true);
                updateField("paymentMethod", value as CheckoutForm["paymentMethod"]);
              }}
              options={[
                ...(stripeConfig?.enabled
                  ? [{
                      value: "card",
                      marks: "card" as const,
                      label: "Carte bancaire",
                      hint: "Paiement sécurisé par Stripe",
                      badge: stripeConfig.mode === "sandbox" ? "Mode test" : undefined,
                      detail: stripeConfig.mode === "sandbox" ? (
                        <p>
                          <strong className="font-semibold text-foreground">Mode test : aucun débit réel.</strong>{" "}
                          Utilisez la carte 4242 4242 4242 4242, une date d&apos;expiration future et un CVC au choix.
                        </p>
                      ) : (
                        <p>Vous serez redirigé vers la page de paiement sécurisée Stripe pour saisir votre carte.</p>
                      ),
                    }]
                  : []),
                ...(klarnaOffered
                  ? [{
                      value: "klarna",
                      marks: "klarna" as const,
                      label: "Klarna",
                      hint: "Payez plus tard ou en plusieurs fois",
                      badge: stripeConfig?.mode === "sandbox" ? "Mode test" : undefined,
                      detail: <p>Vous serez redirigé vers la page sécurisée Stripe, puis Klarna vous proposera ses options de paiement.</p>,
                    }]
                  : []),
                ...(almaOffered
                  ? [{
                      value: "alma",
                      marks: "alma" as const,
                      label: "Alma",
                      hint: "Payez en plusieurs fois",
                      badge: stripeConfig?.mode === "sandbox" ? "Mode test" : undefined,
                      detail: <p>Vous serez redirigé vers la page sécurisée Stripe, puis Alma vous proposera son échéancier.</p>,
                    }]
                  : []),
                ...(paypalConfig?.enabled
                  ? [{
                      value: "paypal",
                      marks: "paypal" as const,
                      label: "PayPal",
                      hint: "En une ou quatre fois",
                      badge: paypalConfig.mode === "sandbox" ? "Mode test" : undefined,
                      detail: (
                        <>
                          <p>Payez en une fois, ou en 4X si votre achat est éligible. Votre commande est enregistrée à l&apos;ouverture de PayPal.</p>
                          <PayLaterMessage amount={totals.subtotalTtc} />
                        </>
                      ),
                    }]
                  : []),
                { value: "bank", marks: "bank" as const, label: "Virement bancaire", hint: "Par virement à la commande", detail: <p>{BANK_TRANSFER_MESSAGE}</p> },
                {
                  value: "cheque",
                  marks: "cheque" as const,
                  label: "Payer par chèque",
                  hint: "Envoyé par courrier",
                  detail: <ChequeInstructions amount={totals.subtotalTtc} />,
                },
              ]}
            />
          </CheckoutPanel>
          </div>
        </section>

        <aside aria-label="Récapitulatif" className="lg:sticky lg:top-[11.5rem] lg:flex lg:max-h-[calc(100dvh-12.25rem)] lg:flex-col lg:self-start">
          <div className="overflow-hidden rounded-t-2xl border border-b-0 border-[var(--co-line)] bg-white lg:min-h-0 lg:overflow-y-auto">
            <div className="border-b border-dashed border-border px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm! font-semibold!">Votre commande</h2>
                <Link href="/cart" className="rounded text-xs font-semibold text-[var(--co-royal)] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  Modifier ·{" "}
                  {items.reduce((sum, item) => sum + item.qty, 0)} article
                  {items.reduce((sum, item) => sum + item.qty, 0) > 1 ? "s" : ""}
                </Link>
              </div>
            </div>

            <div className="max-h-[236px] space-y-3 overflow-y-auto px-4 py-3">
              {items.map((item) => {
                const image = item.image?.trim()
                  ? getImageUrl(item.image)
                  : null;
                const totalsForItem = itemTotals(item);

                return (
                  <div key={item.key} className="flex gap-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-[var(--co-line)] bg-white">
                      {image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={image}
                          alt={item.title}
                          className="h-full w-full bg-white object-contain"
                          loading="lazy"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-muted-foreground">
                          <ShoppingCart className="size-4" />
                        </div>
                      )}
                      <span className="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-foreground px-1.5 text-xs font-semibold text-background">
                        {item.qty}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm! font-semibold!">
                        {item.title}
                      </p>
                      {item.variantLabel ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {item.variantLabel}
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-end justify-between gap-3">
                        <span className="text-xs text-muted-foreground">
                          {formatEuro(totalsForItem.unitHt)} HT
                        </span>
                        <span className="text-sm font-bold tabular-nums">
                          {formatEuro(totalsForItem.lineTtc)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-dashed border-border px-4 py-3 text-sm">
              <SummaryRow label="Produits HT" value={formatEuro(totals.productsHt)} />
              <SummaryRow
                label="Produits TTC"
                value={formatEuro(totals.productsTtc)}
              />
              <SummaryRow
                label={
                  carrierMode
                    ? (chosenOption?.name ?? "Livraison")
                    : visibleForm.deliveryMethod === "pickup"
                      ? "Retrait magasin"
                      : "Livraison"
                }
                value={totals.freeShipping ? "Offerte" : shippingPending ? "À confirmer" : formatEuro(totals.shipping)}
              />
              {totals.discount > 0 ? (
                <SummaryRow label={`Code ${pricing.quote?.couponCode ?? ""}`} value={`−${formatEuro(totals.discount)}`} />
              ) : null}
              <CouponField pricing={pricing} />
              {submitError ? (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              ) : null}

              {/* The order is only possible once the server has checked the prices and the stock. */}
              {pricing.issues.length > 0 ? (
                <div role="alert" className="space-y-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  {pricing.issues.map((issue) => (
                    <p key={`${issue.id}:${issue.variantId ?? ""}`}>{issue.message}</p>
                  ))}
                  <Link href="/cart" className="inline-block font-semibold underline underline-offset-4">
                    Corriger mon panier
                  </Link>
                </div>
              ) : pricing.status === "error" ? (
                <p role="alert" className="text-sm text-destructive">
                  Les prix n’ont pas pu être vérifiés.{" "}
                  <button type="button" onClick={pricing.refresh} className="font-semibold underline underline-offset-4">
                    Réessayer
                  </button>
                </p>
              ) : pricing.status === "loading" ? (
                <p className="text-xs text-muted-foreground" aria-live="polite">Vérification des prix…</p>
              ) : null}

              <VacationReminder />
            </div>
          </div>
          <div className="relative shrink-0 rounded-b-2xl bg-[var(--co-ink)] p-4 text-white">
            <div aria-hidden="true" className="absolute inset-x-0 -top-px border-t-2 border-dashed border-[var(--co-thread)]" />
            <div className="mb-3 flex items-baseline justify-between gap-4 pt-1" aria-live="polite">
              <span className="text-sm font-medium text-white/75">Total TTC</span>
              <span className="text-[34px] font-semibold leading-none tabular-nums">{formatEuro(totals.subtotalTtc)}</span>
            </div>
            {stepError?.fromPay ? (
              <p role="alert" className="mb-3! flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm! font-semibold text-[#c4121f]">
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                Validez d’abord l’étape {stepError.step} : {["Vos coordonnées", "Adresse de livraison", "Livraison"][stepError.step - 1]}.
              </p>
            ) : null}
              {paymentChoice === "paypal" ? (
                pricing.blocking || (carrierMode && (quoteLoading || !chosenOption)) ? (
                  <p role="status" className="rounded-xl bg-white/10 px-3 py-3 text-center text-sm! font-semibold">Les boutons PayPal s&apos;affichent dès que le total est confirmé.</p>
                ) : (
                  <PayPalButtons
                    onDark
                    amount={totals.subtotalTtc}
                    prepare={() => (readyToOrder() ? async () => (await placeOrder())?.id ?? null : null)}
                    onDone={(orderId, result) => {
                      closeCart(orderId);
                      keepOrderInAddress(orderId);
                      setPaypalDone({ orderId, ...result });
                    }}
                    onAbort={(orderId) => {
                      // The order is saved: it is paid from its own page, never ordered a second time.
                      setIsRedirecting(true);
                      closeCart(orderId);
                      window.location.assign(`/checkout?paypal_pay=${encodeURIComponent(orderId)}`);
                    }}
                  />
                )
              ) : (
              <Button
                type="submit"
                disabled={isSubmitting || isRedirecting || pricing.blocking || (carrierMode && (quoteLoading || !chosenOption))}
                className="h-12 w-full rounded-full bg-[#ffd23f] text-sm font-semibold text-[#0f1f45] hover:bg-white focus-visible:ring-[#ffd23f]/60 disabled:bg-white/15 disabled:text-white/70 disabled:opacity-100">
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {isRedirecting ? "Redirection vers Stripe..." : "Confirmation..."}
                  </>
                ) : (
                  paymentChoice === "card" || paymentChoice === "klarna" || paymentChoice === "alma" ? (
                    <>
                      <LockKeyhole className="size-4" aria-hidden="true" />
                      Payer {formatEuro(totals.subtotalTtc)}
                    </>
                  ) : (
                    "Confirmer la commande"
                  )
                )}
              </Button>
              )}

            <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-white/65">
              <LockKeyhole className="size-3.5" aria-hidden="true" />
              Commande et données client protégées
            </p>
          </div>
        </aside>
      </form>
    </main>
  );
}

function buildOrderTotalsPayload(
  items: CartItem[],
  totals: {
    productsHt: number;
    productsTtc: number;
    shipping: number;
    subtotalTtc: number;
  },
  couponCode?: string | null,
): OrderTotalsPayload {
  // Only what the customer chose. The server prices the order itself; `total` is the amount the customer
  // saw, which the server compares with its own and refuses the order when they differ.
  const orderItems: OrderItemPayload[] = items.map((item) => ({
    id: item.productId,
    ...(item.variantId ? { variantId: item.variantId } : {}),
    quantity: Math.max(1, Math.floor(item.qty ?? 1)),
  }));

  return {
    items: orderItems,
    total: roundMoney(totals.subtotalTtc),
    deliveryFee: roundMoney(totals.shipping),
    // Only a code the server accepted: a refused one would make the order fail.
    ...(couponCode ? { couponCode } : {}),
  };
}

async function createAuthenticatedCheckoutOrder(
  token: string,
  form: CheckoutForm,
  payload: OrderTotalsPayload,
  savedAddressId?: string,
) {
  const addressId = savedAddressId ?? (await createClientAddress(token, {
      country: form.country.trim(),
      street: form.address.trim(),
      City: form.city.trim(),
      state: form.city.trim() || form.country.trim(),
      zipCode: form.postalCode.trim() || "-",
    })).id;

  return createAuthenticatedOrder(token, {
    ...payload,
    addressId,
  });
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * One step of the checkout. The open step shows its fields and a "Continuer" button; a confirmed step folds into a
 * summary row with a green check and a "Modifier" button; the steps still to come are greyed out.
 */
function CheckoutPanel({
  step,
  title,
  description,
  status,
  summary,
  error,
  onEdit,
  onContinue,
  children,
}: {
  step: number;
  icon?: typeof User;
  title: string;
  description: string;
  status: "done" | "open" | "locked";
  summary: string;
  error: string | null;
  onEdit?: () => void;
  onContinue?: () => void;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(status);
  useEffect(() => {
    // Moving on or going back by the customer's own action: bring the step they are now working on into view.
    if (previous.current !== "open" && status === "open") {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    previous.current = status;
  }, [status]);

  if (status === "done") {
    return (
      <section aria-labelledby={`checkout-step-${step}`} className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-[#153675] text-white">
          <Check className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`checkout-step-${step}`} ref={heading} tabIndex={-1} className="text-sm! font-semibold! leading-tight outline-none">
            {title}
            <span className="sr-only"> : étape confirmée</span>
          </h2>
          {summary ? <p className="mt-0.5! truncate text-xs! text-muted-foreground">{summary}</p> : null}
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`Modifier : ${title}`}>
          <Pencil className="size-4" aria-hidden="true" />
          Modifier
        </button>
      </section>
    );
  }

  if (status === "locked") {
    return (
      <section aria-labelledby={`checkout-step-${step}`} className="flex items-center gap-3 px-4 py-3 opacity-60 sm:px-5">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-[#b4c2dc] text-xs font-semibold tabular-nums text-muted-foreground">{step}</span>
        <h2 id={`checkout-step-${step}`} className="text-sm! font-semibold! leading-tight text-muted-foreground">{title}</h2>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={`checkout-step-${step}`}
      className="grid gap-3 p-4 sm:p-5 md:grid-cols-[1.75rem_minmax(0,1fr)]">
      <span
        aria-hidden="true"
        className="hidden size-7 place-items-center rounded-full bg-[#d6202e] text-xs font-semibold tabular-nums text-white ring-4 ring-[#d6202e]/15 md:grid">
        {step}
      </span>
      <div className="min-w-0">
        <h2 id={`checkout-step-${step}`} ref={heading} tabIndex={-1} className="scroll-mt-48 text-lg! font-semibold! leading-7! outline-none">
          {title}
        </h2>
        <p className="text-xs! leading-5 text-muted-foreground">{description}</p>
        <div className="mt-4 space-y-4">{children}</div>
        {error ? <p id={`checkout-error-${step}`} role="alert" className="mt-4! rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm! leading-6 text-destructive">{error}</p> : null}
        {onContinue ? (
          <div className="mt-4 flex justify-end">
            <Button type="button" onClick={onContinue} className="h-11 w-full rounded-full bg-[#153675] px-8 text-sm font-semibold text-white hover:bg-[#0f1f45] sm:w-auto">Continuer</Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

type TicketOption = {
  value: string;
  label: string;
  hint: string;
  icon: typeof Truck;
  /** Logo shown in place of the icon. */
  image?: string;
  aside?: string;
  badge?: string;
};

/**
 * Selectable "tickets": a stub with an icon, a perforation, then the details.
 * The chosen ticket fills its stub and wears a "Choisi" tag. A native radio
 * stays in the DOM (visually hidden) for keyboard and screen-reader users.
 */
function TicketChoices({
  legend,
  name,
  value,
  onChange,
  options,
}: {
  legend: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: TicketOption[];
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-sm font-medium">{legend}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => {
          const selected = option.value === value;
          const id = `${name}-${option.value}`;
          const Icon = option.icon;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={cn(
                "relative grid min-h-16 cursor-pointer grid-cols-[3.5rem_minmax(0,1fr)] rounded-xl border bg-background transition-[border-color,box-shadow] duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary motion-reduce:transition-none",
                selected
                  ? "border-primary shadow-md ring-1 ring-primary"
                  : "border-border hover:border-primary/50",
              )}>
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {selected ? (
                <span className="absolute -top-2.5 right-3 rounded-sm bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                  Choisi
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className={cn(
                  "grid place-items-center rounded-l-[11px] border-r border-dashed transition-colors duration-200 motion-reduce:transition-none",
                  selected
                    ? "border-primary-foreground/40 bg-primary text-primary-foreground"
                    : "border-border bg-muted text-muted-foreground",
                )}>
                {option.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={option.image} alt="" className="max-h-10 max-w-12 object-contain" />
                ) : (
                  <Icon className="size-5" strokeWidth={1.75} />
                )}
              </span>
              <span className="flex min-w-0 flex-col justify-center gap-0.5 px-3 py-2.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold leading-tight">{option.label}</span>
                  {option.badge ? (
                    <span className="rounded-sm bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">
                      {option.badge}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs leading-5 text-muted-foreground">{option.hint}</span>
                {option.aside ? (
                  <span className="text-sm font-bold leading-none tabular-nums">{option.aside}</span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function SavedAddressPicker({
  addresses,
  selectedAddressId,
  onSelect,
  onCreate,
  onEdit,
  onDelete,
}: {
  addresses: CustomerAddress[];
  selectedAddressId: string;
  onSelect: (addressId: string) => void;
  onCreate: () => void;
  onEdit: (address: CustomerAddress) => void;
  onDelete: (addressId: string) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="text-base! leading-6 text-[#5b6b8a]">
        L&apos;adresse choisie sert à la facturation et à la livraison.
      </p>

      <div role="radiogroup" aria-label="Adresses enregistrées" className="grid gap-4 md:grid-cols-2">
        {addresses.map((address) => (
          <SavedAddressCard
            key={address.id}
            address={address}
            isSelected={address.id === selectedAddressId}
            onSelect={() => onSelect(address.id)}
            onEdit={() => onEdit(address)}
            onDelete={() => onDelete(address.id)}
          />
        ))}

        <button
          type="button"
          onClick={onCreate}
          className="flex min-h-[170px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[4px] border-2 border-dashed border-[#b4c2dc] bg-transparent px-4 py-6 text-base font-medium text-[#153675] transition-colors duration-200 hover:border-[#153675] hover:bg-[#f2f5fa] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153675]">
          <Plus className="size-6" aria-hidden="true" />
          Ajouter une adresse
        </button>
      </div>
    </div>
  );
}

const ADDRESS_KIND_LABEL: Record<AddressKind, string> = {
  livraison: "Livraison",
  facturation: "Facturation",
  mixte: "Livraison et facturation",
};

/** A saved address, laid out like the label on a parcel. */
function SavedAddressCard({
  address,
  isSelected,
  onSelect,
  onEdit,
  onDelete,
}: {
  address: CustomerAddress;
  isSelected: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const inputId = `checkout-address-${address.id}`;
  const fullName = [address.firstName, address.lastName].filter(Boolean).join(" ");
  const cityLine = [address.postalCode, address.city].filter(Boolean).join(" ");
  const streetLines = [address.street, address.apartment].filter(Boolean);
  const title = address.label.trim() || "Mon adresse";

  return (
    <article
      className={cn(
        "relative flex flex-col rounded-[4px] bg-white transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#153675]",
        isSelected
          ? "border-2 border-[#153675] shadow-[0_2px_0_rgba(15,31,69,0.12)]"
          : "border border-[#d5deee] hover:border-[#153675]/60",
      )}>
      {isSelected ? (
        <span className="absolute -top-2.5 right-3 rounded-[3px] bg-[#153675] px-2 py-0.5 text-xs font-medium text-white">
          Livraison ici
        </span>
      ) : null}

      <label htmlFor={inputId} className="flex flex-1 cursor-pointer items-start gap-3 px-4 pb-4 pt-4">
        <input
          id={inputId}
          type="radio"
          name="checkout-saved-address"
          checked={isSelected}
          onChange={onSelect}
          className="mt-1 size-5 shrink-0 accent-[#153675]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-lg! font-semibold! leading-tight! text-[#0f1f45]">{title}</h3>
            {address.isDefault ? (
              <span className="rounded-[3px] bg-[#eef2f9] px-2 py-0.5 text-xs font-medium text-[#153675]">
                Par défaut
              </span>
            ) : null}
          </div>
          <p className="mt-0.5! text-sm! text-[#5b6b8a]">{ADDRESS_KIND_LABEL[address.kind] ?? ADDRESS_KIND_LABEL.mixte}</p>

          <address className="mt-3 space-y-0.5 text-[15px] not-italic leading-snug text-[#0f1f45]">
            {fullName ? <p className="font-medium">{fullName}</p> : null}
            {address.company ? <p>{address.company}</p> : null}
            {streetLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            {cityLine ? <p>{cityLine}</p> : null}
            {address.country ? <p>{address.country}</p> : null}
          </address>

          {address.phone ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-[#5b6b8a]">
              <Phone className="size-4 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">{address.phone}</span>
            </p>
          ) : null}
        </div>
      </label>

      <div className="flex items-center gap-2 border-t border-dashed border-[#b4c2dc] px-2 py-1">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Modifier l’adresse ${title}`}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded px-3 text-sm font-medium text-[#153675] transition-colors duration-200 hover:bg-[#f2f5fa] focus-visible:outline focus-visible:outline-2">
          <Pencil className="size-4" aria-hidden="true" />
          Modifier
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Supprimer l’adresse ${title}`}
          className="ml-auto inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded px-3 text-sm font-medium text-[#5b6b8a] transition-colors duration-200 hover:bg-[#fdecee] hover:text-[#d6202e] focus-visible:outline focus-visible:outline-2">
          <Trash2 className="size-4" aria-hidden="true" />
          Supprimer
        </button>
      </div>
    </article>
  );
}

function CheckoutAddressEditor({
  mode,
  form,
  error,
  saving,
  onFieldChange,
  onSave,
  onCancel,
}: {
  mode: "create" | "edit";
  form: CheckoutAddressForm;
  error: string | null;
  saving: boolean;
  onFieldChange: <K extends keyof CheckoutAddressForm>(
    key: K,
    value: CheckoutAddressForm[K],
  ) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-[4px] border-2 border-dashed border-[#b4c2dc] bg-white p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-xl! font-semibold! leading-tight! text-[#0f1f45]">
            {mode === "edit" ? "Modifier l’adresse" : "Nouvelle adresse"}
          </h3>
          <p className="mt-1! text-sm! text-[#5b6b8a]">
            {mode === "edit"
              ? "Corrigez les champs puis enregistrez."
              : "Elle sera enregistrée dans votre compte."}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onCancel}
          aria-label="Fermer l’éditeur d’adresse">
          <X className="size-4" />
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-3 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="mt-5 grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_210px]">
          <TextField
            id="checkout-address-label"
            label="Nom de l'adresse"
            value={form.label}
            onChange={(value) => onFieldChange("label", value)}
            icon={Home}
            required
          />
          <div className="space-y-2">
            <Label htmlFor="checkout-address-kind">Usage</Label>
            <Select
              value={form.kind}
              onValueChange={(value) =>
                onFieldChange("kind", value as AddressKind)
              }>
              <SelectTrigger id="checkout-address-kind" className="h-12 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="livraison">Livraison</SelectItem>
                <SelectItem value="facturation">Facturation</SelectItem>
                <SelectItem value="mixte">Livraison et facturation</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="checkout-address-first-name"
            label="Prénom"
            value={form.firstName}
            onChange={(value) => onFieldChange("firstName", value)}
            autoComplete="given-name"
            required
          />
          <TextField
            id="checkout-address-last-name"
            label="Nom"
            value={form.lastName}
            onChange={(value) => onFieldChange("lastName", value)}
            autoComplete="family-name"
            required
          />
        </div>

        <TextField
          id="checkout-address-street"
          label="Adresse"
          value={form.street}
          onChange={(value) => onFieldChange("street", value)}
          autoComplete="street-address"
          icon={MapPin}
          required
        />
        <TextField
          id="checkout-address-apartment"
          label="Appartement, bâtiment, détails (facultatif)"
          value={form.apartment}
          onChange={(value) => onFieldChange("apartment", value)}
          autoComplete="address-line2"
          icon={DoorOpen}
        />

        <div className="grid gap-4 sm:grid-cols-[1fr_150px_170px]">
          <TextField
            id="checkout-address-city"
            label="Ville"
            value={form.city}
            onChange={(value) => onFieldChange("city", value)}
            autoComplete="address-level2"
            icon={Building2}
            required
          />
          <TextField
            id="checkout-address-postal"
            label="Code postal"
            value={form.postalCode}
            onChange={(value) => onFieldChange("postalCode", value)}
            autoComplete="postal-code"
            icon={Hash}
          />
          <CountrySelect
            id="checkout-address-country"
            value={form.country}
            onChange={(value) => onFieldChange("country", value)}
          />
        </div>

        <label
          htmlFor="checkout-address-default"
          className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[4px] border border-[#d5deee] bg-[#f2f5fa] px-3 py-2 text-[15px] font-medium text-[#0f1f45]">
          <input
            id="checkout-address-default"
            type="checkbox"
            checked={form.isDefault}
            onChange={(event) =>
              onFieldChange("isDefault", event.target.checked)
            }
            className="size-5 accent-[#153675]"
          />
          Utiliser comme adresse par défaut
        </label>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} className="h-12 rounded-[4px] px-6 text-base">
          Annuler
        </Button>
        <Button type="button" onClick={onSave} disabled={saving} className="h-12 rounded-[4px] bg-[#153675] px-6 text-base text-white hover:bg-[#0f1f45]">
          <Save className="size-4" aria-hidden="true" />
          {saving ? "Enregistrement…" : "Enregistrer l’adresse"}
        </Button>
      </div>
    </div>
  );
}

function ManualAddressFields({
  form,
  onFieldChange,
  onCreateAddress,
  showAddressBookActions,
}: {
  form: CheckoutForm;
  onFieldChange: <K extends keyof CheckoutForm>(
    key: K,
    value: CheckoutForm[K],
  ) => void;
  onCreateAddress: () => void;
  showAddressBookActions: boolean;
}) {
  return (
    <div className="grid gap-4">
      {showAddressBookActions ? (
        <div className="flex flex-col gap-3 rounded-md border border-dashed border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>Aucune adresse enregistrée pour ce compte.</span>
          <button
            type="button"
            onClick={onCreateAddress}
            className="inline-flex min-h-10 items-center gap-2 text-left font-semibold text-primary hover:underline">
            <Plus className="size-4" />
            Ajouter une adresse
          </button>
        </div>
      ) : null}
      <TextField
        id="checkout-address"
        label="Adresse"
        value={form.address}
        onChange={(value) => onFieldChange("address", value)}
        autoComplete="street-address"
        icon={MapPin}
        required
      />
      <div className="grid gap-4 sm:grid-cols-[1fr_150px_160px]">
        <TextField
          id="checkout-city"
          label="Ville"
          value={form.city}
          onChange={(value) => onFieldChange("city", value)}
          autoComplete="address-level2"
          icon={Building2}
          required
        />
        <TextField
          id="checkout-postal"
          label="Code postal"
          value={form.postalCode}
          onChange={(value) => onFieldChange("postalCode", value)}
          autoComplete="postal-code"
          icon={Hash}
        />
        <CountrySelect
          id="checkout-country"
          value={form.country}
          onChange={(value) => onFieldChange("country", value)}
        />
      </div>
    </div>
  );
}

/** Civilité: Monsieur, Madame or Autre, as three buttons. */
function TitleChoice({ value, onChange }: { value: CheckoutForm["title"]; onChange: (value: CheckoutForm["title"]) => void }) {
  const options: Array<{ value: CheckoutForm["title"]; label: string }> = [
    { value: "M", label: "Monsieur" },
    { value: "Mme", label: "Madame" },
    { value: "Autre", label: "Autre" },
  ];
  return (
    <div className="space-y-2">
      <span id="checkout-title-label" className="block text-sm leading-none font-medium">
        Civilité
      </span>
      <div role="radiogroup" aria-labelledby="checkout-title-label" className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 text-sm sm:min-w-24 sm:flex-none sm:px-4 font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153675]",
                selected ? "border-[#153675] bg-[#153675] text-white" : "border-[#d5deee] bg-white text-[#0f1f45] hover:border-[#153675]",
              )}>
              {selected ? <Check className="size-4" aria-hidden="true" /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  icon: Icon = User,
  required = false,
  minLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  icon?: typeof User;
  required?: boolean;
  minLength?: number;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </Label>
      <div className="relative">
        <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          minLength={minLength}
          required={required}
          className={cn("h-11 pl-10", type === "date" && "pr-3")}
        />
      </div>
    </div>
  );
}

function CountrySelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listboxId = `${id}-listbox`;
  // Chrome offers saved addresses on anything whose id, name or label looks like a country, so the box gets a neutral id.
  const inputId = `${id.replace(/country/g, "zone")}-box`;
  const options =
    value && !countryOptions.some((country) => country.name === value)
      ? [{ code: "custom", name: value }, ...countryOptions]
      : countryOptions;
  const normalizedQuery = query.trim().toLocaleLowerCase("fr");
  const filteredOptions = normalizedQuery
    ? options.filter((country) =>
        country.name.toLocaleLowerCase("fr").includes(normalizedQuery),
      )
    : options;

  function selectCountry(countryName: string) {
    onChange(countryName);
    setQuery("");
    setActiveIndex(0);
    setIsOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) =>
        filteredOptions.length === 0
          ? 0
          : Math.min(current + 1, filteredOptions.length - 1),
      );
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
      return;
    }

    if (event.key === "Enter" && isOpen && filteredOptions[activeIndex]) {
      event.preventDefault();
      selectCountry(filteredOptions[activeIndex].name);
      return;
    }

    if (event.key === "Escape") {
      setIsOpen(false);
      setQuery("");
      setActiveIndex(0);
    }
  }

  return (
    <div
      className="relative space-y-2"
      onBlur={(event) => {
        const nextFocus =
          event.relatedTarget instanceof Node ? event.relatedTarget : null;

        if (!nextFocus || !event.currentTarget.contains(nextFocus)) {
          setIsOpen(false);
          setQuery("");
          setActiveIndex(0);
        }
      }}>
      <Label htmlFor={inputId}>
        Pays
        <span className="text-destructive">*</span>
      </Label>
      <div className="relative">
        {(() => {
          const code = countryCodeFromName(value);
          const Flag = code ? flags[code as keyof typeof flags] : undefined;
          return Flag && !isOpen ? (
            <span className="pointer-events-none absolute top-1/2 left-3 flex h-4 w-6 -translate-y-1/2 items-center overflow-hidden rounded-[2px]" aria-hidden="true">
              <Flag title="" />
            </span>
          ) : (
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          );
        })()}
        <Input
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={isOpen}
          aria-required
          // Chrome ignores "off" on fields it recognises as an address, so the name is neutral too.
          name={`${inputId}-q`}
          autoComplete="nope"
          data-form-type="other"
          data-lpignore="true"
          value={isOpen ? query : value}
          onFocus={() => {
            setIsOpen(true);
            setQuery("");
            setActiveIndex(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Rechercher un pays"
          required
          className="h-12 pr-10 pl-12"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setIsOpen((open) => !open);
            setQuery("");
            setActiveIndex(0);
          }}
          aria-label={
            isOpen ? "Fermer la liste des pays" : "Ouvrir la liste des pays"
          }>
          <ChevronDown
            className={
              isOpen
                ? "size-4 rotate-180 transition-transform"
                : "size-4 transition-transform"
            }
          />
        </Button>
      </div>

      {isOpen ? (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-background p-1 shadow-lg">
          {filteredOptions.length > 0 ? (
            filteredOptions.map((country, index) => {
              const isSelected = country.name === value;
              const isActive = index === activeIndex;

              return (
                <button
                  key={country.code}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={cn(
                    "flex min-h-10 w-full items-center justify-between gap-3 rounded-sm px-3 py-2 text-left text-sm text-foreground",
                    isActive
                      ? "bg-primary/10"
                      : "hover:bg-primary/5",
                  )}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectCountry(country.name)}>
                  <span className="flex items-center gap-3">
                    {(() => {
                      const Flag = flags[country.code as keyof typeof flags];
                      return Flag ? (
                        <span className="flex h-4 w-6 shrink-0 items-center overflow-hidden rounded-[2px]" aria-hidden="true">
                          <Flag title="" />
                        </span>
                      ) : (
                        <span className="w-6 shrink-0" />
                      );
                    })()}
                    {country.name}
                  </span>
                  {isSelected ? <Check className="size-4 text-primary" /> : null}
                </button>
              );
            })
          ) : (
            <div className="px-3 py-4 text-sm text-muted-foreground">
              Aucun pays trouve.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}
