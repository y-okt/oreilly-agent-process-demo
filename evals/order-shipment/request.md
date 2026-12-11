ダッシュボードの注文一覧で、注文番号を押したら、一覧の横にその注文の配送状況を出してほしいです。サポートの担当が、問い合わせの電話を受けながら確かめるのに使います。

- 配送状況は `GET /api/shipments/<注文番号>` で取れます（配送業者・状況・更新日）。
- 注文番号はボタンにしてください。
- パネルは `data-testid="shipment-panel"` にして、中に注文番号を `data-testid="shipment-order-id"`、状況を `data-testid="shipment-status"` で出してください。
