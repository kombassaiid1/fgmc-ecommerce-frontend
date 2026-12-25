import { useRef, useState } from "react";
import { ActionList, Button, Popover, type ActionListItemDescriptor } from "@shopify/polaris";
import { MenuHorizontalIcon } from "@shopify/polaris-icons";

/** A "more actions" button; choosing an entry closes the menu. */
export function ActionsMenu({ label, items }: { label: string; items: ActionListItemDescriptor[] }) {
  const [open, setOpen] = useState(false);
  const activator = useRef<HTMLSpanElement>(null);
  return (
    <Popover
      active={open}
      onClose={() => setOpen(false)}
      preferredAlignment="right"
      activator={
        <span ref={activator}>
          <Button
            variant="tertiary"
            icon={MenuHorizontalIcon}
            accessibilityLabel={label}
            ariaExpanded={open}
            onClick={() => setOpen((value) => !value)}
          />
        </span>
      }
    >
      <ActionList
        actionRole="menuitem"
        items={items.map((item) => ({
          ...item,
          // Back to the menu button first, so a dialog opened from here returns focus to it.
          onAction: () => {
            activator.current?.querySelector("button")?.focus();
            item.onAction?.();
          },
        }))}
        onActionAnyItem={() => setOpen(false)}
      />
    </Popover>
  );
}
