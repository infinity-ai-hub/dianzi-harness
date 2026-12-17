/** Account controls and home headings in the supported client languages. */
export const dictionaries = {
  zh: {
    synced: '已成功同步 {count} 个模型',
    account: '账号与余额', disconnect: '退出并断开模型', usdBalance: '账号余额（美元）', credits: '剩余积分', refresh: '刷新余额', topup: '积分充值', orders: '最近五笔订单', noOrders: '暂无充值订单', models: '模型接入', modelHint: '同步会创建或复用 dianzi-harness 专用令牌，调用模型会消耗账号积分。重新同步将更新点子开工模型列表。', ownApi: '使用自己的 API', success: '已到账', pending: '待支付', paymentFailed: '支付失败', usdAmount: '充值金额（美元）', method: '支付方式', minimum: '单笔最低充值金额', airwallex: '空中云汇',
    sync: '同步模型', syncing: '正在同步模型…', syncFailed: '模型未同步，点击重试', login: '登录', register: '注册', wallet: '算力充值', close: '关闭', browser: '在浏览器中打开', heading: '今天想做点什么？', name: '点子开工', currency: 'USD',
    access: '登录点子开工账号，查看算力余额、充值和使用明细。', empty: '暂无消费记录', balance: '算力余额', profile: '个人资料', usage: '使用明细', logout: '退出登录', custom: '自定义算力', quote: '获取报价', pay: '确认下单', continue: '前往支付', failed: '无法同步，请在浏览器中打开', unknown: '订单状态未知，请先到钱包核对', retry: '重试',
  },
  en: {
    synced: 'Models synced: {count}',
    account: 'Account and balance', disconnect: 'Sign out and disconnect models', usdBalance: 'Balance (USD)', credits: 'Remaining credits', refresh: 'Refresh balance', topup: 'Top up credits', orders: 'Last five orders', noOrders: 'No orders yet', models: 'Model access', modelHint: 'Sync creates or reuses the dianzi-harness token and updates the Dianzi model list. Model calls spend account credits.', ownApi: 'Use your own API', success: 'Paid', pending: 'Pending', paymentFailed: 'Payment failed', usdAmount: 'Amount (USD)', method: 'Payment method', minimum: 'Minimum amount', airwallex: 'Airwallex',
    sync: 'Sync models', syncing: 'Syncing models…', syncFailed: 'Models unavailable · Retry', login: 'Sign in', register: 'Sign up', wallet: 'Top up credits', close: 'Close', browser: 'Open in browser', heading: 'What’s on your mind?', name: '点子开工', currency: 'USD',
    access: 'Sign in to view credits, top up and check usage.', empty: 'No usage yet', balance: 'Credits', profile: 'Profile', usage: 'Usage', logout: 'Sign out', custom: 'Custom credits', quote: 'Get quote', pay: 'Create order', continue: 'Pay now', failed: 'Sync failed. Open in browser.', unknown: 'Order status unknown. Check your wallet first.', retry: 'Retry',
  },
  ja: {
    synced: '{count} 件のモデルを同期しました',
    account: 'アカウントと残高', disconnect: 'ログアウトしてモデルを切断', usdBalance: '残高（米ドル）', credits: '残りポイント', refresh: '残高を更新', topup: 'チャージ', orders: '直近5件の注文', noOrders: '注文はありません', models: 'モデル接続', modelHint: '同期すると dianzi-harness トークンを作成または再利用し、モデル一覧を更新します。利用時にポイントを消費します。', ownApi: '自分の API を使用', success: '支払済み', pending: '保留中', paymentFailed: '決済失敗', usdAmount: '金額（米ドル）', method: '決済方法', minimum: '最低金額', airwallex: 'Airwallex',
    sync: 'モデルを同期', syncing: '同期中…', syncFailed: 'モデル同期を再試行', login: 'ログイン', register: '新規登録', wallet: 'クレジットを追加', close: '閉じる', browser: 'ブラウザで開く', heading: '何を始めましょうか？', name: '点子开工', currency: 'USD',
    access: 'ログインして残高、チャージ、利用明細を確認できます。', empty: '利用履歴はありません', balance: '残高', profile: 'プロフィール', usage: '利用明細', logout: 'ログアウト', custom: '数量', quote: '見積もり', pay: '注文する', continue: '支払いへ', failed: '同期できません。ブラウザで開いてください', unknown: '注文状況をウォレットで確認してください', retry: '再試行',
  },
  es: {
    synced: 'Modelos sincronizados: {count}',
    account: 'Cuenta y saldo', disconnect: 'Salir y desconectar modelos', usdBalance: 'Saldo (USD)', credits: 'Créditos restantes', refresh: 'Actualizar saldo', topup: 'Recargar créditos', orders: 'Últimos cinco pedidos', noOrders: 'Sin pedidos', models: 'Acceso a modelos', modelHint: 'La sincronización crea o reutiliza el token dianzi-harness y actualiza la lista. Las llamadas consumen créditos.', ownApi: 'Usar mi API', success: 'Pagado', pending: 'Pendiente', paymentFailed: 'Pago fallido', usdAmount: 'Importe (USD)', method: 'Forma de pago', minimum: 'Importe mínimo', airwallex: 'Airwallex',
    sync: 'Sincronizar modelos', syncing: 'Sincronizando…', syncFailed: 'Reintentar sincronización', login: 'Iniciar sesión', register: 'Registrarse', wallet: 'Recargar créditos', close: 'Cerrar', browser: 'Abrir en el navegador', heading: '¿Qué tienes en mente?', name: '点子开工', currency: 'USD',
    access: 'Inicia sesión para ver tu saldo, recargar y consultar el uso.', empty: 'Sin consumo', balance: 'Saldo', profile: 'Perfil', usage: 'Uso', logout: 'Cerrar sesión', custom: 'Créditos', quote: 'Consultar precio', pay: 'Crear pedido', continue: 'Pagar', failed: 'No se pudo sincronizar. Abre el navegador.', unknown: 'Comprueba el pedido en tu cartera.', retry: 'Reintentar',
  },
  fr: {
    synced: 'Modèles synchronisés : {count}',
    account: 'Compte et solde', disconnect: 'Déconnexion et arrêt des modèles', usdBalance: 'Solde (USD)', credits: 'Crédits restants', refresh: 'Actualiser', topup: 'Recharger', orders: 'Cinq dernières commandes', noOrders: 'Aucune commande', models: 'Accès aux modèles', modelHint: 'La synchronisation crée ou réutilise le jeton dianzi-harness et actualise la liste. Les appels consomment des crédits.', ownApi: 'Utiliser mon API', success: 'Payé', pending: 'En attente', paymentFailed: 'Échec du paiement', usdAmount: 'Montant (USD)', method: 'Mode de paiement', minimum: 'Montant minimum', airwallex: 'Airwallex',
    sync: 'Synchroniser les modèles', syncing: 'Synchronisation…', syncFailed: 'Réessayer la synchronisation', login: 'Connexion', register: 'Inscription', wallet: 'Recharger les crédits', close: 'Fermer', browser: 'Ouvrir dans le navigateur', heading: 'Une idée en tête ?', name: '点子开工', currency: 'USD',
    access: 'Connectez-vous pour consulter votre solde, recharger et suivre votre utilisation.', empty: 'Aucune utilisation', balance: 'Solde', profile: 'Profil', usage: 'Utilisation', logout: 'Déconnexion', custom: 'Crédits', quote: 'Voir le prix', pay: 'Commander', continue: 'Payer', failed: 'Échec de synchronisation. Ouvrez le navigateur.', unknown: 'Vérifiez la commande dans le portefeuille.', retry: 'Réessayer',
  },
  de: {
    synced: 'Synchronisierte Modelle: {count}',
    account: 'Konto und Guthaben', disconnect: 'Abmelden und Modelle trennen', usdBalance: 'Guthaben (USD)', credits: 'Restpunkte', refresh: 'Aktualisieren', topup: 'Guthaben aufladen', orders: 'Letzte fünf Bestellungen', noOrders: 'Keine Bestellungen', models: 'Modellzugang', modelHint: 'Die Synchronisierung erstellt oder nutzt das dianzi-harness-Token und aktualisiert die Modellliste. Anfragen verbrauchen Guthaben.', ownApi: 'Eigene API nutzen', success: 'Bezahlt', pending: 'Offen', paymentFailed: 'Zahlung fehlgeschlagen', usdAmount: 'Betrag (USD)', method: 'Zahlungsart', minimum: 'Mindestbetrag', airwallex: 'Airwallex',
    sync: 'Modelle synchronisieren', syncing: 'Synchronisierung…', syncFailed: 'Erneut synchronisieren', login: 'Anmelden', register: 'Registrieren', wallet: 'Guthaben aufladen', close: 'Schließen', browser: 'Im Browser öffnen', heading: 'Was hast du vor?', name: '点子开工', currency: 'USD',
    access: 'Melde dich an, um Guthaben und Verbrauch zu sehen oder aufzuladen.', empty: 'Noch kein Verbrauch', balance: 'Guthaben', profile: 'Profil', usage: 'Verbrauch', logout: 'Abmelden', custom: 'Menge', quote: 'Preis prüfen', pay: 'Bestellen', continue: 'Bezahlen', failed: 'Synchronisierung fehlgeschlagen. Im Browser öffnen.', unknown: 'Bestellung in der Wallet prüfen.', retry: 'Erneut versuchen',
  },
  ru: {
    synced: 'Синхронизировано моделей: {count}',
    account: 'Аккаунт и баланс', disconnect: 'Выйти и отключить модели', usdBalance: 'Баланс (USD)', credits: 'Остаток баллов', refresh: 'Обновить баланс', topup: 'Пополнение', orders: 'Последние пять заказов', noOrders: 'Нет заказов', models: 'Доступ к моделям', modelHint: 'Синхронизация создаёт или использует токен dianzi-harness и обновляет список. Запросы расходуют баллы.', ownApi: 'Использовать свой API', success: 'Оплачено', pending: 'Ожидает оплаты', paymentFailed: 'Ошибка оплаты', usdAmount: 'Сумма (USD)', method: 'Способ оплаты', minimum: 'Минимальная сумма', airwallex: 'Airwallex',
    sync: 'Синхронизировать модели', syncing: 'Синхронизация…', syncFailed: 'Повторить синхронизацию', login: 'Войти', register: 'Регистрация', wallet: 'Пополнить баланс', close: 'Закрыть', browser: 'Открыть в браузере', heading: 'О чём поговорим?', name: '点子开工', currency: 'USD',
    access: 'Войдите, чтобы проверить баланс, пополнить счёт и посмотреть расходы.', empty: 'Нет расходов', balance: 'Баланс', profile: 'Профиль', usage: 'Расходы', logout: 'Выйти', custom: 'Сумма', quote: 'Узнать цену', pay: 'Создать заказ', continue: 'Оплатить', failed: 'Ошибка синхронизации. Откройте в браузере.', unknown: 'Проверьте заказ в кошельке.', retry: 'Повторить',
  },
  pt: {
    synced: 'Modelos sincronizados: {count}',
    account: 'Conta e saldo', disconnect: 'Sair e desconectar modelos', usdBalance: 'Saldo (USD)', credits: 'Créditos restantes', refresh: 'Atualizar saldo', topup: 'Recarregar créditos', orders: 'Últimos cinco pedidos', noOrders: 'Sem pedidos', models: 'Acesso aos modelos', modelHint: 'A sincronização cria ou reutiliza o token dianzi-harness e atualiza a lista. As chamadas consomem créditos.', ownApi: 'Usar minha API', success: 'Pago', pending: 'Pendente', paymentFailed: 'Falha no pagamento', usdAmount: 'Valor (USD)', method: 'Forma de pagamento', minimum: 'Valor mínimo', airwallex: 'Airwallex',
    sync: 'Sincronizar modelos', syncing: 'Sincronizando…', syncFailed: 'Tentar sincronizar novamente', login: 'Entrar', register: 'Criar conta', wallet: 'Comprar créditos', close: 'Fechar', browser: 'Abrir no navegador', heading: 'O que você tem em mente?', name: '点子开工', currency: 'USD',
    access: 'Entre para consultar saldo, recargas e uso.', empty: 'Sem consumo', balance: 'Saldo', profile: 'Perfil', usage: 'Uso', logout: 'Sair', custom: 'Créditos', quote: 'Consultar preço', pay: 'Criar pedido', continue: 'Pagar', failed: 'Falha ao sincronizar. Abra no navegador.', unknown: 'Confira o pedido na carteira.', retry: 'Tentar de novo',
  },
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Dianzi sidebar and home copy. */
    dianzi: keyof typeof dictionaries.zh
  }
}
