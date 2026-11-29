# G2 contextual screen navigation and input behavior

## Official menu contract used

Manifest registers a `menuObject` on startup and includes it on every
`rebuildPageContainer`. Official SDK 0.0.16 validates up to 10 app menu items;
IDs must be unique nonzero unsigned 32-bit integers, and each label is limited
to 32 UTF-8 bytes. System-owned Display off, Brightness, and Close entries stay
outside the app's menu payload.

Menu selections arrive as `menuItemClickEvent.itemID` on the same SDK event
subscription, independently of the event-capture container. The OS contextual
overlay sends foreground-enter/foreground-exit events while it opens/closes;
those are not navigation gestures and do not tear down the Manifest session.
Menu actions are fire-and-forget and selecting one closes the OS menu.

## Manifest navigation

Every generated app screen gets a shortcut based on its stable screen ID.
Labels are derived from current screen titles and clipped to the SDK's UTF-8
limit. Choosing a shortcut changes the displayed screen, resets focus to its
first control, and leaves app records untouched.

When an app has more than 10 screens, the menu shows the first 9 screen
shortcuts and a `More screens` item. Each selection of that item advances to
the next overflow screen, wrapping after the final one. The HUD's Up/Down
navigation remains available for every screen. Screen definitions changed in
Studio take effect in the menu after reconnect/re-registration.

The app does not replace or intercept system menu entries, and it does not use
the menu to exit the app. The official root double-press exit contract remains
unchanged.

## Rapid input boundaries

The runtime accepts distinct click events into a FIFO of up to 32 pending
actions. It captures the target at acceptance, assigns unique action IDs,
queues writes serially, and visibly rejects input after the queue is full.
An official `DOUBLE_CLICK_EVENT` is one event; it is never counted as two
clicks. At a non-root screen it returns to the first screen. At the root, the
runtime waits for already accepted writes, then calls the official system exit
method with confirmation mode `1`.

The app cannot make the host emit two single-click events when it classifies a
rapid physical press as a double press. The official root exit confirmation
must not be replaced with app-defined exit UI. The contextual menu provides
an alternative way to jump to screens without repeated swipes.

## Verification boundary

Automated tests cover the official SDK's menu models and validator, normalized
SDK menu events, Studio and standalone menu registration, edited labels and
stable IDs after reconnect, overflow cycling, focus reset, saved-data
preservation, and the SDK foreground-overlay sequence. The bundled official
simulator transport was replayed through SDK event handling. That replay is not
a native Windows simulator rendering/input pass. Native simulator and physical
G2/R1 menu operation still require owner retesting after publishing this change.
