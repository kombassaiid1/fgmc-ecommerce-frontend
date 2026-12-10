"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Banner } from "@shopify/polaris";
import { toast } from "sonner";

import { useOrderStates } from "@/lib/use-order-states";
import { addCartAddress, createCartOrder, getShopCart, quoteCartOrder, type CartOrderDraft, type CartOrderLine, type CartOrderQuote, type ShopCartDetail } from "@/lib/api/abandoned-carts";
import { getStripePublicConfig } from "@/lib/api/stripe";
import styles from "./order.module.css";

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const NEW = "new";
const EMPTY_ADDRESS = { street: "", zipCode: "", city: "", country: "France" };

/** One line as the administrator edits it. The fields are text so that they can be emptied while typing. */
type Line = { id: string; variantId?: string; quantity: string; price?: string };

const toNumber = (value: string) => Number(value.replace(",", ".").trim());

export default function NewOrderPage() {
  const { cartId } = useParams<{ cartId: string }>();
  const [cart, setCart] = useState<ShopCartDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getShopCart(cartId, controller.signal)
      .then(setCart)
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [cartId]);

  const blocked = cart?.orderedAt ? "Ce panier est déjà commandé." : cart && !cart.client ? "Ce visiteur n’a pas de compte : une commande doit être rattachée à un client." : null;

  return (
    <div className={styles.page}>
      <Link className={styles.back} href={`/admin_ben/orders/paniers/${encodeURIComponent(cartId)}`}>← Retour au panier</Link>
      <h1 className={styles.title}>Créer une commande</h1>
      {error || blocked ? <Banner tone="critical" title={error ?? blocked ?? ""} /> : null}
      {!cart && !error ? <p className={styles.muted}>Chargement du panier...</p> : null}
      {cart?.client && !blocked ? <OrderForm cart={cart} client={cart.client} /> : null}
    </div>
  );
}

function OrderForm({ cart, client }: { cart: ShopCartDetail; client: NonNullable<ShopCartDetail["client"]> }) {
  const router = useRouter();
  const { options: stateOptions } = useOrderStates();
  const [lines, setLines] = useState<Line[]>(() => cart.items.map((item) => ({ id: item.id, variantId: item.variantId || undefined, quantity: String(item.quantity) })));
  const [couponInput, setCouponInput] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [addressId, setAddressId] = useState(client.addresses[0]?.id ?? NEW);
  const [draft, setDraft] = useState(EMPTY_ADDRESS);
  const [editing, setEditing] = useState(false);
  const [addresses, setAddresses] = useState(client.addresses);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [carrierId, setCarrierId] = useState("");
  const [freeShipping, setFreeShipping] = useState(false);
  const [mobile, setMobile] = useState(client.phoneNumber ?? "");
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<"" | "bank" | "cash" | "card">("");
  const [etat, setEtat] = useState("");
  const [sendLink, setSendLink] = useState(true);
  const [cardAvailable, setCardAvailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<{ key: string; quote: CartOrderQuote | null; error: string | null }>({ key: "", quote: null, error: null });

  useEffect(() => {
    void getStripePublicConfig().then((config) => setCardAvailable(Boolean(config?.enabled))).catch(() => undefined);
  }, []);

  const payload: CartOrderLine[] = lines.map((line) => ({
    id: line.id,
    ...(line.variantId ? { variantId: line.variantId } : {}),
    quantity: Math.max(0, Math.floor(toNumber(line.quantity) || 0)),
    ...(line.price !== undefined ? { unitHt: toNumber(line.price) || 0 } : {}),
  }));
  const linesValid = payload.length > 0 && payload.every((line) => line.quantity >= 1 && (line.unitHt === undefined || line.unitHt > 0));
  const addressReady = addressId !== NEW || Object.values(draft).every((value) => value.trim());
  const order: CartOrderDraft = {
    lines: payload,
    ...(couponCode ? { couponCode } : {}),
    ...(addressReady ? (addressId === NEW ? { address: draft } : { addressId }) : {}),
    ...(carrierId ? { carrierId } : {}),
    freeShipping,
  };
  const key = linesValid ? JSON.stringify(order) : "";
  const current = Boolean(key) && result.key === key;
  // The last answer stays on screen while a new one is worked out, so the page does not jump.
  const quote = result.quote;
  const quoteError = current ? result.error : null;
  const option = quote?.options.find((o) => o.carrierId === quote.carrierId);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    // A short wait so that typing does not send one request per letter.
    const timer = window.setTimeout(() => {
      quoteCartOrder(cart.id, JSON.parse(key) as CartOrderDraft, controller.signal)
        .then((next) => setResult({ key, quote: next, error: null }))
        .catch((reason: Error) => { if (!controller.signal.aborted) setResult((previous) => ({ key, quote: previous.quote, error: reason.message })); });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cart.id, key]);

  const missing = [
    !linesValid && "des quantités et des prix valides",
    !addressReady && "une adresse",
    current && addressReady && quote?.carrierRequired && !option && "un mode de livraison",
    option?.needsMobile && !mobile.trim() && "un mobile",
    !payment && "le paiement",
    !etat && "l’état de la commande",
  ].filter(Boolean) as string[];
  const ready = current && !quoteError && !missing.length && quote !== null && !quote.issues.length && !quote.couponError;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !quote || !payment) return;
    setSaving(true);
    setFailure(null);
    try {
      const created = await createCartOrder(cart.id, {
        ...order,
        carrierId: option?.carrierId,
        ...(option?.needsMobile ? { mobile } : {}),
        payment,
        etat,
        ...(note.trim() ? { note } : {}),
        sendPaymentLink: payment === "card" && sendLink,
        total: quote.totals.totalTtc,
      });
      toast.success("Commande créée.");
      created.warnings.forEach((warning) => toast.warning(warning));
      router.push(`/admin_ben/orders/${encodeURIComponent(created.orderId)}`);
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : "La commande n’a pas pu être créée.");
      setSaving(false);
    }
  };

  const change = (index: number, patch: Partial<Line>) => {
    setFailure(null);
    setLines((all) => all.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };
  const priced = (line: Line) => quote?.lines.find((q) => q.id === line.id && (q.variantId ?? undefined) === line.variantId);
  const selected = addresses.find((address) => address.id === addressId);
  const name = `${client.firstName} ${client.lastName}`;

  const saveAddress = async () => {
    setSavingAddress(true);
    setAddressError(null);
    try {
      const saved = await addCartAddress(cart.id, draft);
      setAddresses((all) => [saved, ...all]);
      setAddressId(saved.id);
      setEditing(false);
      toast.success("Adresse enregistrée.");
    } catch (reason) {
      setAddressError(reason instanceof Error ? reason.message : "L’adresse n’a pas pu être enregistrée.");
    } finally {
      setSavingAddress(false);
    }
  };

  const pickAddress = (value: string) => {
    setAddressError(null);
    setFailure(null);
    setAddressId(value);
    setEditing(false);
    if (value === NEW) setDraft(EMPTY_ADDRESS);
  };
  const modify = () => {
    if (!selected) return;
    setDraft({ street: selected.street, zipCode: selected.zipCode, city: selected.City, country: selected.country });
    setAddressId(NEW);
    setEditing(true);
  };

  const addressOptions = (
    <>
      {addresses.map((address) => <option key={address.id} value={address.id}>{address.street}, {address.City}</option>)}
      <option value={NEW}>{editing ? "Adresse modifiée" : "Nouvelle adresse"}</option>
    </>
  );
  const addressBlock = (
    <address className={styles.address}>
      <span>{name}</span>
      <span>{selected?.street ?? draft.street}</span>
      <span>{selected?.zipCode ?? draft.zipCode} {selected?.City ?? draft.city}</span>
      <span>{selected?.country ?? draft.country}</span>
      {client.phoneNumber ? <span>{client.phoneNumber}</span> : null}
    </address>
  );

  return (
    <form className={styles.form} onSubmit={submit}>
      <section className={styles.card}>
        <h2>Produits</h2>
        <div className={styles.body}>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>Produit</th><th>Description</th><th>Référence</th><th>Prix unitaire (HT)</th><th>Quantité</th><th>Prix (HT)</th><th><span className={styles.hidden}>Actions</span></th></tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const info = priced(line);
                  const item = cart.items.find((i) => i.id === line.id && (i.variantId || undefined) === line.variantId);
                  const title = info?.title ?? item?.title ?? "Produit";
                  const label = info?.variantLabel ?? item?.variantLabel;
                  const image = info?.image ?? item?.image;
                  const stock = info?.stock ?? item?.stock;
                  return (
                    <tr key={`${line.id}:${line.variantId ?? ""}`}>
                      <td className={styles.thumb}>
                        {image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={image} alt="" />
                        ) : null}
                      </td>
                      <td>{title}{label ? <small>{label}</small> : null}</td>
                      <td>{info?.reference ?? item?.reference ?? "--"}</td>
                      <td>
                        <input className={styles.field} inputMode="decimal" aria-label={`Prix unitaire HT de ${title}`} value={line.price ?? (info ? info.unitHt.toFixed(2) : "")} onChange={(event) => change(index, { price: event.target.value })} />
                      </td>
                      <td>
                        <input className={`${styles.field} ${styles.quantity}`} type="number" min={1} step={1} aria-label={`Quantité de ${title}`} value={line.quantity} onChange={(event) => change(index, { quantity: event.target.value })} />
                        {stock != null ? <small>En stock {stock}</small> : null}
                      </td>
                      <td>{info ? euro.format(info.lineHt) : "--"}</td>
                      <td className={styles.right}>
                        <button type="button" className={styles.remove} disabled={lines.length === 1} title={lines.length === 1 ? "Une commande a au moins un produit" : undefined} onClick={() => setLines(lines.filter((_, i) => i !== index))}>Retirer</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v6m0 3v1" /></svg>
            <span>Les prix sont affichés hors taxes.</span>
          </p>
          <div className={styles.row}><span className={styles.label}>Devise</span><span>Euro (EUR)</span></div>
          <div className={styles.row}><span className={styles.label}>Langue</span><span>Français</span></div>
          {quote?.issues.length ? <Banner tone="critical">{quote.issues.join(" ")}</Banner> : null}
        </div>
      </section>

      <section className={styles.card}>
        <h2>Bons de réduction</h2>
        <div className={styles.body}>
          <div className={styles.row}>
            <label className={styles.label} htmlFor="coupon">Code du bon d’achat</label>
            <div className={styles.inline}>
              <input id="coupon" className={styles.field} value={couponInput} onChange={(event) => setCouponInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setCouponCode(couponInput.trim()); } }} />
              <button type="button" className={styles.primary} disabled={!couponInput.trim()} onClick={() => setCouponCode(couponInput.trim())}>Ajouter le bon</button>
              {couponCode ? <button type="button" className={styles.remove} onClick={() => { setCouponCode(""); setCouponInput(""); }}>Retirer le bon</button> : null}
            </div>
          </div>
          {couponCode && quote?.couponError ? <Banner tone="critical">{quote.couponError}</Banner> : null}
          {couponCode && quote?.couponCode ? <Banner tone="success">Bon {quote.couponCode} appliqué.</Banner> : null}
        </div>
      </section>

      <section className={styles.card}>
        <h2>Adresses</h2>
        <div className={styles.body}>
          <div className={styles.columns}>
            <div className={styles.column}>
              <label htmlFor="delivery-address">Livraison</label>
              <select id="delivery-address" className={styles.field} value={addressId} onChange={(event) => pickAddress(event.target.value)}>{addressOptions}</select>
              <div className={styles.box}>
                {addressBlock}
                {selected ? <button type="button" className={styles.outline} onClick={modify}>Modifier</button> : null}
              </div>
            </div>
            <div className={styles.column}>
              <label htmlFor="invoice-address">Facture</label>
              <select id="invoice-address" className={styles.field} disabled value={addressId}>{addressOptions}</select>
              <div className={styles.box}>
                {addressBlock}
                <span className={styles.muted}>Identique à la livraison</span>
              </div>
            </div>
          </div>
          {addressId === NEW ? (
            <fieldset className={styles.newAddress}>
              <legend>{editing ? "Modifier l’adresse (pour cette commande)" : "Nouvelle adresse"}</legend>
              {([["street", "Rue", "street-address"], ["zipCode", "Code postal", "postal-code"], ["city", "Ville", "address-level2"], ["country", "Pays", "country-name"]] as const).map(([field, label, autoComplete]) => (
                <label key={field}>
                  {label}
                  <input className={styles.field} autoComplete={autoComplete} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (addressReady) void saveAddress(); } }} value={draft[field]} onChange={(event) => setDraft((value) => ({ ...value, [field]: event.target.value }))} />
                </label>
              ))}
              <div className={styles.addressActions}>
                <button type="button" className={styles.primary} disabled={!addressReady || savingAddress} onClick={() => void saveAddress()}>{savingAddress ? "Enregistrement..." : "Enregistrer l’adresse"}</button>
                {!addressReady ? <span className={styles.muted}>Remplissez les quatre champs.</span> : null}
                {addressError ? <Banner tone="critical">{addressError}</Banner> : null}
              </div>
            </fieldset>
          ) : null}
        </div>
      </section>

      <section className={styles.card}>
        <h2>Livraison</h2>
        <div className={styles.body}>
          <div className={styles.row}>
            <label className={styles.label} htmlFor="carrier">Mode de livraison</label>
            <select id="carrier" className={styles.field} value={quote?.carrierId ?? ""} onChange={(event) => setCarrierId(event.target.value)} disabled={!quote?.options.length}>
              {quote?.options.length && !quote.carrierId ? <option value="">{addressReady ? "Aucun mode utilisable" : "Complétez l’adresse"}</option> : null}
              {!quote?.options.length ? <option value="">{!addressReady ? "Complétez l’adresse" : quote?.carrierRequired === false ? "Aucun transporteur configuré" : "Aucun mode disponible"}</option> : null}
              {quote?.options.map((o) => (
                <option key={o.carrierId} value={o.carrierId} disabled={Boolean(o.unavailable) || o.total === null}>
                  {o.name}{o.unavailable ? ` : ${o.unavailable}` : o.total === null ? "" : ` · ${o.total ? euro.format(o.total) : "Gratuit"}`}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.row}><span className={styles.label}>Frais de port (TTC)</span><strong>{euro.format(quote?.totals.shippingTtc ?? 0)}</strong></div>
          <div className={styles.row}>
            <span className={styles.label} id="free-label">Livraison gratuite</span>
            <div className={styles.toggle} role="group" aria-labelledby="free-label">
              <button type="button" aria-pressed={!freeShipping} onClick={() => setFreeShipping(false)}>Non</button>
              <button type="button" aria-pressed={freeShipping} onClick={() => setFreeShipping(true)}>Oui</button>
            </div>
          </div>
          {option?.needsMobile ? (
            <div className={styles.row}>
              <label className={styles.label} htmlFor="mobile">Mobile (SMS du transporteur)</label>
              <input id="mobile" className={styles.field} type="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} />
            </div>
          ) : null}
        </div>
      </section>

      <section className={styles.card}>
        <h2>Récapitulatif</h2>
        <div className={styles.body}>
          <dl className={styles.totals} aria-live="polite" aria-busy={!current}>
            {([["Total produits (HT)", quote?.totals.productsHt], ["Total bons de réduction (HT)", quote?.totals.discountHt], ["Total frais de port (HT)", quote?.totals.shippingHt], ["Total des taxes", quote?.totals.taxes], ["Total (HT)", quote?.totals.totalHt], ["Total (TTC)", quote?.totals.totalTtc]] as const).map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value === undefined ? "--" : euro.format(value)}</dd></div>
            ))}
          </dl>
          <div className={styles.row}>
            <label className={styles.label} htmlFor="note">Message de la commande<small>Visible par l’équipe uniquement</small></label>
            <textarea id="note" className={`${styles.field} ${styles.area}`} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          <div className={styles.row}>
            <label className={styles.label} htmlFor="payment">Paiement *</label>
            <select id="payment" className={styles.field} required value={payment} onChange={(event) => setPayment(event.target.value as typeof payment)}>
              <option value="">Choisissez</option>
              <option value="bank">Virement bancaire</option>
              <option value="cash">Paiement à la livraison</option>
              {cardAvailable ? <option value="card">Paiement par carte bancaire</option> : null}
            </select>
          </div>
          {payment === "card" ? (
            <div className={styles.row}>
              <span />
              <label className={styles.check}><input type="checkbox" checked={sendLink} onChange={(event) => setSendLink(event.target.checked)} />Envoyer un e-mail au client contenant le lien pour effectuer le paiement.</label>
            </div>
          ) : null}
          <div className={styles.row}>
            <label className={styles.label} htmlFor="state">État de la commande *</label>
            <select id="state" className={styles.field} required value={etat} onChange={(event) => setEtat(event.target.value)}>
              <option value="">Choisissez</option>
              {stateOptions.map((state) => <option key={state.value} value={state.value}>{state.label}</option>)}
            </select>
          </div>
          <div className={styles.row}>
            <span />
            <div className={styles.submit}>
              {failure || quoteError ? <Banner tone="critical">{failure ?? quoteError}</Banner> : null}
              <button type="submit" className={styles.primary} disabled={!ready || saving}>{saving ? "Création..." : "Créer une commande"}</button>
              {missing.length ? <p className={styles.muted}>Il manque : {missing.join(", ")}.</p> : null}
              <p className={styles.muted}>La commande sera réelle : le client reçoit un e-mail de confirmation et elle est envoyée à Dolibarr.</p>
            </div>
          </div>
        </div>
      </section>
    </form>
  );
}
