# Inventory Check demo

This repository fixture keeps the Inventory Check demonstration reproducible. A new Inventory Check app using this definition was added to the saved library with two fictional items; Court Ledger and ConnectIQ were preserved unchanged. It does not restore earlier deleted test records. See `docs/HACKATHON-SUBMISSION-READINESS.md`.

The definition is offline and permission-free. It exercises generic persistent collections, stable enum choices, dynamic forms, searchable lists, structured filters, sorting, pagination and a derived total. It is not a live inventory service and contains no real stock data.

To try it, create a new app in Manifest by describing an equipment inventory with item name, quantity, condition choices and inspection date, then compare the generated definition with `definition.json`. Do not overwrite an existing saved app to import this example.
