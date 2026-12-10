"use client";

import { useState } from "react";
import { Banner, BlockStack, Button, Modal, Select, Text, TextField } from "@shopify/polaris";
import { toast } from "sonner";

import { changeOrderCarrier, getOrderCarriers, type OrderCarrierOptions } from "@/lib/api/order-carrier";

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

/** "Modifier" on the order's carrier: pick another method of its products, and the delivery price. */
export function CarrierEdit({ orderId, onChanged }: { orderId: string; onChanged: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<OrderCarrierOptions | null>(null);
  const [carrierId, setCarrierId] = useState("");
  const [fee, setFee] = useState("");
  const [mobile, setMobile] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setOpen(true);
    setData(null);
    setError(null);
    setCarrierId("");
    setFee("");
    try {
      const next = await getOrderCarriers(orderId);
      setData(next);
      setMobile(next.mobile ?? "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de charger les transporteurs.");
    }
  };

  const option = data?.options.find((o) => o.carrierId === carrierId);
  const feeTtc = Number(fee.replace(",", "."));
  const difference = data && fee.trim() && Number.isFinite(feeTtc) ? Math.round((feeTtc - data.currentFeeTtc) * 100) / 100 : 0;
  const ready = Boolean(option && fee.trim() && Number.isFinite(feeTtc) && feeTtc >= 0 && (!option.needsMobile || mobile.trim()));

  const pick = (value: string) => {
    setError(null);
    setCarrierId(value);
    const total = data?.options.find((o) => o.carrierId === value)?.total;
    setFee(total === null || total === undefined ? "" : total.toFixed(2));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await changeOrderCarrier(orderId, { carrierId, feeTtc, ...(option?.needsMobile ? { mobile } : {}) });
      toast.success("Transporteur modifié.");
      setOpen(false);
      await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Le transporteur n’a pas pu être changé.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button onClick={() => void start()}>Modifier le transporteur</Button>
      <Modal
        open={open}
        onClose={() => { if (!saving) setOpen(false); }}
        title="Modifier le transporteur"
        primaryAction={{ content: "Enregistrer", disabled: !ready, loading: saving, onAction: () => void save() }}
        secondaryActions={[{ content: "Annuler", disabled: saving, onAction: () => setOpen(false) }]}>
        <Modal.Section>
          <BlockStack gap="300">
            {error ? <Banner tone="critical">{error}</Banner> : null}
            {!data && !error ? <Text as="p" tone="subdued">Chargement des transporteurs...</Text> : null}
            {data ? (
              <>
                <Select
                  label="Transporteur"
                  placeholder="Choisissez"
                  value={carrierId}
                  onChange={pick}
                  options={data.options.map((o) => ({
                    value: o.carrierId,
                    disabled: o.needsRelay,
                    label: `${o.name}${o.carrierId === data.currentCarrierId ? " (actuel)" : ""}${o.needsRelay ? " : le client doit choisir son point relais" : o.total === null ? " : prix à saisir" : ` · ${o.total ? euro.format(o.total) : "Gratuit"}`}`,
                  }))}
                />
                {option ? <TextField label="Frais de port TTC (€)" autoComplete="off" inputMode="decimal" value={fee} onChange={(value) => { setError(null); setFee(value); }} helpText={`Actuellement ${euro.format(data.currentFeeTtc)}.`} /> : null}
                {option?.needsMobile ? <TextField label="Mobile (SMS du transporteur)" autoComplete="tel" value={mobile} onChange={setMobile} /> : null}
                {difference ? <Banner tone="warning">Le total de la commande {difference > 0 ? "augmente" : "diminue"} de {euro.format(Math.abs(difference))}. La facture Dolibarr n’est pas mise à jour automatiquement.</Banner> : null}
              </>
            ) : null}
          </BlockStack>
        </Modal.Section>
      </Modal>
    </>
  );
}
