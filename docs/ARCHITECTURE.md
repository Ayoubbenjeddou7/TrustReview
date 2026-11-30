# TrustReview — Conception et architecture

> Projet Blockchain IGL4 2026 — Ayoub Ben Jeddou, Ahmed Ben Salem, Ala Eddine Karchoud.
> Diagrammes en Mermaid (rendus directement sur GitHub). Code en anglais, documentation en français.

## 1. En une phrase

TrustReview est une plateforme d'**avis clients infalsifiables** : un client ne peut noter un commerce que s'il y a **réellement payé** via le smart contract, un avis **ne peut jamais être supprimé** (ni par le commerçant, ni par la plateforme), et toute modération est **collective et publique**.

## 2. Problème

| Problème | Conséquence aujourd'hui |
|----------|-------------------------|
| Faux avis positifs (achetés, rédigés par le commerçant) | La note ne reflète pas la réalité |
| Avis négatifs supprimés par la plateforme ou sur demande du commerçant | Le client ne voit qu'une partie de la vérité, sans le savoir |
| Avis modifiés après coup, sans trace | Impossible de savoir ce qui était écrit à l'origine |
| Faux avis négatifs d'un concurrent | Un commerce honnête est pénalisé |

Point commun : **tout dépend de l'opérateur de la plateforme**. Il décide quels avis existent, et personne ne peut vérifier qu'il ne cache rien.

## 3. Pourquoi une blockchain (et pas une base de données)

| Propriété recherchée | Base de données classique | TrustReview |
|----------------------|---------------------------|-------------|
| Seuls les vrais clients notent | Déclaratif, invérifiable | Avis lié à un **paiement on-chain** de `msg.sender` |
| Un avis ne disparaît pas | `DELETE` possible par l'opérateur | **Aucune fonction de suppression** dans le contrat |
| Historique des modifications | Écrasé | Version d'origine conservée on-chain + événement |
| Modération | Invisible, une seule personne | **Quorum 2 sur 3**, raison publique, réversible |
| Note moyenne | Calculée par l'opérateur | Calculée par le contrat, vérifiable par tous |
| Contrôle par un tiers | Impossible | Le navigateur lit le contrat **sans passer par notre serveur** |

Ce que la blockchain **ne** garantit **pas** (voir §14) : que le contenu d'un avis soit vrai, ni qu'un commerçant ne fasse pas d'achats fictifs depuis d'autres wallets (on rend seulement cela coûteux et visible).

## 4. Acteurs et rôles

| Acteur | Comment il est reconnu | Peut faire | Ne peut pas faire |
|--------|------------------------|------------|-------------------|
| **Administrateur** | `owner()` du contrat (`Ownable2Step`) | Valider / refuser une demande de commerce, suspendre un commerce, retirer la commission | Toucher à un avis, masquer, changer les modérateurs |
| **Modérateur** (×3) | Fixés **au déploiement**, non modifiables | Voter pour masquer / rétablir un avis ou une réponse (quorum 2/3) | Supprimer, modifier, modérer son propre commerce ou son propre avis |
| **Commerçant** | `shop.owner` | Demander un commerce, gérer ses produits, répondre une fois par avis, rembourser, retirer ses gains | Acheter chez lui, noter son commerce, modifier/supprimer un avis |
| **Client** | Toute adresse qui a payé | Acheter, laisser **un** avis par achat, le modifier **une** fois sous 7 jours, signaler un contenu | Noter sans achat, noter deux fois le même achat, modifier l'avis d'un autre |
| **Visiteur** | Aucun compte | Consulter, **vérifier un avis contre la blockchain** | Écrire quoi que ce soit |

Les rôles côté site sont **déduits de la chaîne** (`owner()`, `isModerator()`, propriétaires de commerces) : le backend ne stocke aucun rôle modifiable à la main.

## 5. Décisions de conception

| # | Décision | Justification |
|---|----------|---------------|
| D1 | **Texte de l'avis stocké on-chain** (≤ 500 octets) | C'est la seule façon de garantir que même notre serveur ne peut pas le faire disparaître. Coût : gas, texte public pour toujours (l'interface avertit). |
| D2 | **Preuve d'achat = paiement via le contrat** | Le commerçant ne peut pas « oublier » d'enregistrer un client mécontent. |
| D3 | **Commission de 2 %** sur chaque achat | Modèle économique réaliste ; chaque achat fictif pour s'auto-noter coûte de l'argent. |
| D4 | **Un avis par wallet et par commerce tous les 30 jours** | Un même wallet ne peut pas empiler des avis sur un commerce. |
| D5 | **Fenêtre d'avis de 90 jours** après l'achat | Un avis porte sur une expérience récente. |
| D6 | **Une seule modification, sous 7 jours**, l'original reste lisible | Corriger une faute sans pouvoir réécrire l'histoire. |
| D7 | **Droit de réponse unique** du commerçant | Équilibre ; la réponse est elle aussi non supprimable. |
| D8 | **Modération par quorum 2 sur 3**, raison codifiée, **réversible** | Aucun modérateur seul ne peut censurer ; une erreur se corrige ; rien n'est effacé. |
| D9 | **Modérateurs fixés au déploiement** | L'administrateur ne peut pas nommer des modérateurs complaisants pour censurer. |
| D10 | **Remboursement possible sans retirer le droit d'avis** ; l'avis affiche « remboursé » | Évite « l'achat du silence » d'un client mécontent. |
| D11 | Commerces **sur demande + validation admin** | Évite les faux commerces et l'usurpation d'enseignes. |
| D12 | **Paiements en retrait (pull)** : le contrat crédite, chacun retire | Aucun envoi d'ETH pendant un achat ou un remboursement ; un destinataire hostile ne bloque rien ; réentrance neutralisée. |
| D13 | Un commerce **suspendu** n'accepte plus d'achats mais **les avis restent possibles** | Suspendre ne doit pas devenir un moyen de bloquer les critiques. |
| D14 | Connexion **par wallet uniquement** (signature d'un message à usage unique, style SIWE / EIP-4361) | Aucun mot de passe ni email stocké ; moins de données personnelles, moins de surface d'attaque. |
| D15 | **L'indexeur est le seul écrivain** des données issues de la chaîne en base | Une seule source d'écriture, idempotente, reconstructible depuis zéro. |
| D16 | **Signalements hors chaîne** (base), **votes on-chain** | Signaler est gratuit et anti-spam côté serveur ; seule la décision engage la chaîne. |
| D17 | Page publique **« Vérifier un avis »** : le navigateur lit le contrat directement | Prouve que le site n'affiche pas une version trafiquée. |
| D18 | Nom, catégorie et ville du **commerce** on-chain ; description et logo hors chaîne | Le commerce est une entité publique ; la vérification n'a pas besoin du serveur. |

## 6. Architecture globale

```mermaid
flowchart LR
  subgraph Navigateur
    UI[Frontend React / Vite]
    MM[MetaMask]
  end
  subgraph Serveur
    API[API Express / TS]
    IDX[Indexeur d'événements]
    DB[(PostgreSQL)]
    FS[(Logos des commerces)]
  end
  BC[[Hardhat node<br/>TrustReview.sol]]

  UI -- "REST /api/v1 (cookie de session)" --> API
  UI -- "signature (connexion + transactions)" --> MM
  MM -- "transactions signées par l'utilisateur" --> BC
  UI -- "lecture directe (vérification)" --> BC
  API -- Prisma --> DB
  API --> FS
  IDX -- "getLogs + lecture d'état" --> BC
  IDX -- "seul écrivain des données on-chain" --> DB
```

**Le serveur ne possède aucune clé privée de wallet.** Il ne peut ni payer, ni écrire un avis, ni modérer. Il ne fait que : authentifier par signature, indexer, chercher, agréger des statistiques, stocker les descriptions/logos et la file des signalements.

## 7. Stockage : on-chain vs hors chaîne

| Donnée | Où | Pourquoi |
|--------|----|----------|
| Commerce : propriétaire, nom, catégorie, ville, statut | on-chain | Entité publique, nécessaire pour vérifier un avis sans serveur |
| Produits : nom, prix, actif | on-chain | Le prix payé doit être celui affiché |
| Achat : acheteur, produit, montant, commission, date, remboursé | on-chain | C'est la preuve d'achat |
| Avis : note, texte, version d'origine, dates, réponse, état de modération | on-chain | Garantie de non-suppression |
| Soldes à retirer, commission accumulée | on-chain | Argent |
| Description longue, logo du commerce | base / disque | Volumineux, modifiable, non critique |
| Signalements (qui signale quoi) | base | Gratuit, filtrable, anti-spam |
| Sessions, nonces de connexion | base | Purement Web2 |
| Notifications | base | Confort |
| Copie indexée de tout ce qui est on-chain | base | Recherche, tri, statistiques rapides — **jamais la source de vérité** |

**Aucune donnée personnelle** : un client est une adresse. L'interface détecte et signale avant envoi un email, un numéro de téléphone ou un lien dans un avis, car le texte sera public et définitif.

## 8. Cas d'utilisation

```mermaid
flowchart LR
  C([Client])
  M([Commerçant])
  MO([Modérateur])
  A([Administrateur])
  V([Visiteur])

  subgraph TrustReview
    U1(Acheter un produit)
    U2(Laisser un avis)
    U3(Modifier son avis une fois)
    U4(Signaler un contenu)
    U5(Demander un commerce)
    U6(Gérer ses produits)
    U7(Répondre à un avis)
    U8(Rembourser un achat)
    U9(Retirer ses gains)
    U10(Voter masquer / rétablir)
    U11(Valider / refuser / suspendre un commerce)
    U12(Retirer la commission)
    U13(Consulter les commerces et avis)
    U14(Vérifier un avis contre la blockchain)
  end

  C --- U1 & U2 & U3 & U4 & U9
  M --- U5 & U6 & U7 & U8 & U9
  MO --- U10
  A --- U11 & U12
  V --- U13 & U14
  C --- U13
```

## 9. Smart contract `TrustReview.sol`

### 9.1 Constantes

| Constante | Valeur | Rôle |
|-----------|--------|------|
| `FEE_BPS` | 200 (2 %) | Commission plateforme |
| `REVIEW_WINDOW` | 90 jours | Délai pour laisser un avis |
| `EDIT_WINDOW` | 7 jours | Délai pour modifier |
| `REVIEW_COOLDOWN` | 30 jours | Entre deux avis d'un même wallet sur un même commerce |
| `REFUND_WINDOW` | 30 jours | Délai pour rembourser |
| `MAX_COMMENT_BYTES` | 500 | Avis et réponse |
| `MODERATION_QUORUM` | 2 | Votes nécessaires sur 3 modérateurs |

### 9.2 États

**Commerce**

```mermaid
stateDiagram-v2
  [*] --> Pending: applyShop (commerçant)
  Pending --> Active: approveShop (admin)
  Pending --> Rejected: rejectShop (admin)
  Active --> Suspended: suspendShop (admin)
  Suspended --> Active: reinstateShop (admin)
  Rejected --> [*]
```

**Avis** (et, de la même façon, la réponse du commerçant)

```mermaid
stateDiagram-v2
  [*] --> Visible: writeReview (acheteur)
  Visible --> Visible: editReview (1 fois, ≤ 7 j)
  Visible --> Hidden: 2e vote « masquer »
  Hidden --> Visible: 2e vote « rétablir »
```

Aucune transition ne mène à « supprimé ».

### 9.3 Fonctions

| Fonction | Appelant | Vérifications principales | Événement |
|----------|----------|---------------------------|-----------|
| `applyShop(name, category, city)` | tout wallet | textes non vides et bornés | `ShopApplied` |
| `approveShop(id)` / `rejectShop(id)` | admin | commerce `Pending` | `ShopStatusChanged` |
| `suspendShop(id)` / `reinstateShop(id)` | admin | `Active` ↔ `Suspended` | `ShopStatusChanged` |
| `addProduct(shopId, name, price)` | commerçant | propriétaire, commerce `Active`, prix > 0 | `ProductAdded` |
| `updateProduct(id, price, active)` | commerçant | propriétaire, prix > 0 | `ProductUpdated` |
| `buy(productId)` *payable* | client | produit actif, commerce `Active`, acheteur ≠ commerçant, `msg.value == price` | `Purchased` |
| `refund(purchaseId)` *payable* | commerçant | propriétaire, non remboursé, ≤ 30 j, fonds suffisants (solde + `msg.value`) | `Refunded` |
| `writeReview(purchaseId, rating, comment)` | acheteur | c'est son achat, pas encore noté, ≤ 90 j, note 1–5, ≤ 500 octets, cooldown 30 j | `ReviewPosted` |
| `editReview(reviewId, rating, comment)` | auteur | version 1, ≤ 7 j, avis visible | `ReviewEdited` |
| `replyToReview(reviewId, text)` | commerçant | propriétaire du commerce, pas encore répondu, 1–500 octets | `ReplyPosted` |
| `voteHide(reviewId, target, reason)` | modérateur | contenu visible, pas déjà voté ce tour, pas en conflit d'intérêts | `ModerationVote` puis `ContentHidden` |
| `voteRestore(reviewId, target)` | modérateur | contenu masqué, idem | `ModerationVote` puis `ContentRestored` |
| `withdraw()` | tout créancier | solde > 0 | `Withdrawn` |
| `withdrawFees(to)` | admin | commission > 0 | `FeesWithdrawn` |
| `get*` (vues) | tous | — | — |

### 9.4 Règles de sécurité

- **Contrôle d'accès** explicite sur `msg.sender` dans chaque fonction sensible ; erreurs personnalisées nommées (`NotShopOwner`, `NoPurchase`, `AlreadyReviewed`…).
- **Aucun ETH envoyé** pendant `buy`, `refund`, ou la modération : on crédite des soldes (D12). Seuls `withdraw` et `withdrawFees` transfèrent, avec ordre *vérifier → mettre à jour → transférer* et `nonReentrant`.
- **Invariant** testé : `balance(contrat) == Σ soldes + commission accumulée`.
- **Pas de boucle non bornée**, pas d'`owner` sur les avis, pas de fonction de suppression, pas de mise à jour du contrat (pas de proxy).
- Prix vérifié **au moment de l'achat** (`msg.value == price`) : si le commerçant change le prix entre-temps, la transaction échoue au lieu de prélever un autre montant.
- Conflits d'intérêts : un modérateur ne vote pas sur un avis qu'il a écrit ni sur un commerce qui lui appartient.

## 10. Séquences

### 10.1 Achat puis avis

```mermaid
sequenceDiagram
  actor C as Client
  participant UI as Frontend
  participant MM as MetaMask
  participant SC as TrustReview.sol
  participant IDX as Indexeur
  participant DB as PostgreSQL

  C->>UI: « Acheter Café crème (0,01 ETH) »
  UI->>MM: buy(productId) + 0,01 ETH
  MM->>SC: transaction signée
  SC->>SC: vérifie produit, commerce, acheteur ≠ commerçant, montant
  SC-->>SC: crédite commerçant (98 %) + commission (2 %)
  SC-->>MM: événement Purchased(purchaseId…)
  IDX->>SC: getLogs
  IDX->>DB: achat indexé
  C->>UI: note ★★★★ + commentaire
  UI->>UI: alerte si email / téléphone détecté
  UI->>MM: writeReview(purchaseId, 4, texte)
  MM->>SC: transaction signée
  SC->>SC: vérifie acheteur, pas déjà noté, ≤ 90 j, cooldown, note, longueur
  SC-->>MM: ReviewPosted
  IDX->>DB: avis indexé, moyenne et statistiques mises à jour
```

### 10.2 Modération par quorum

```mermaid
sequenceDiagram
  actor U as Utilisateur
  participant API as API
  actor M1 as Modérateur 1
  actor M2 as Modérateur 2
  participant SC as TrustReview.sol

  U->>API: signale l'avis #12 (données personnelles)
  API-->>M1: apparaît dans la file de modération
  M1->>SC: voteHide(12, Review, PersonalData)
  SC-->>SC: 1 vote sur 2 — toujours visible
  M2->>SC: voteHide(12, Review, PersonalData)
  SC-->>SC: quorum atteint — masqué, moyenne recalculée
  SC-->>API: ContentHidden(12, Review, PersonalData)
  Note over SC: le texte reste lisible on-chain : masqué ≠ supprimé
```

### 10.3 Vérification indépendante

```mermaid
sequenceDiagram
  actor V as Visiteur
  participant UI as Frontend
  participant API as API
  participant SC as TrustReview.sol
  V->>UI: ouvre « Vérifier l'avis #7 »
  UI->>API: GET /reviews/7 (ce que le site affiche)
  UI->>SC: getReview(7) (directement, RPC)
  UI->>UI: compare note, texte, auteur, dates, état
  UI-->>V: ✅ conforme ou ❌ écarts listés champ par champ
```

## 11. Backend

### 11.1 Rôle

| Module | Rôle |
|--------|------|
| `auth` | Nonce à usage unique (5 min), message de connexion type EIP-4361, `verifyMessage`, JWT en cookie `httpOnly` + table `Session` (révocation) |
| `indexer` | Lit les événements du contrat par lots, curseur `SyncState`, verrou PostgreSQL, idempotent sur `(txHash, logIndex)`, détecte un redémarrage de chaîne et un nouveau déploiement (sans redémarrer l'API) |
| `shops` | Liste, recherche (catégorie, ville, note), fiche, description/logo (propriétaire uniquement) |
| `reviews` | Lecture, signalement, vérification côté serveur |
| `moderation` | File : contenus signalés, votes en cours (lus en direct sur le contrat) et contenus masqués (pour permettre un vote « rétablir ») ; historique public des décisions |
| `stats` | Répartition des notes, évolution mensuelle, taux de réponse, avis masqués |
| `notifications` | Nouvel avis, réponse reçue, contenu masqué, commerce validé |
| `transactions` | Le navigateur annonce un `txHash` ; le backend vérifie qu'il concerne le contrat puis déclenche une synchronisation immédiate (il n'écrit rien lui-même) |

### 11.2 Sécurité de l'API

- Cookie de session `httpOnly`, `SameSite=Lax` ; protection CSRF par en-tête obligatoire `X-Requested-With: TrustReview` sur les requêtes qui modifient.
- `helmet`, CORS limité à l'origine du frontend, limites de débit (connexion, signalements, upload).
- Validation stricte de toutes les entrées (Zod) ; DTO minimaux en sortie.
- Upload de logo : 2 Mo max, type détecté par les **octets** (PNG/JPEG/WebP), nom aléatoire, hors dossier public.
- Le rôle (admin, modérateur, commerçant) est **relu sur la chaîne**, pas pris dans la session.
- Aucune clé privée dans le dépôt ; secrets générés localement par `npm run setup`.

### 11.3 Modèle de données (résumé)

`Shop`, `Product`, `Purchase`, `Review` (+ `ModerationVote`), `ShopProfile` (description, logo), `Report`, `Notification`, `AuthNonce`, `Session`, `ChainEvent` (journal idempotent), `SyncState`.

## 12. Frontend (en français)

| Page | Contenu |
|------|---------|
| Accueil | Principe, chiffres clés, comment ça marche |
| Commerces | Recherche, filtres, tri par note |
| Fiche commerce | Note, répartition, produits (acheter), avis avec badges *achat vérifié · montant · remboursé · modifié · masqué*, réponses, lien « vérifier » |
| Mes achats | Achats, droit d'avis (délai, cooldown), rédaction / modification |
| Espace commerçant | Demande de commerce, produits, avis à traiter, remboursements, gains, statistiques, QR code |
| Modération | Signalements, votes en cours, historique |
| Administration | Demandes de commerce, suspensions, commission |
| Vérifier un avis | Comparaison site ↔ contrat, publique |
| Notifications | — |

## 13. Tests et démonstration

- **Contrat** : chaque règle de §9 (succès + refus), délais (avance du temps), modération (quorum, conflits, réversibilité), remboursement, invariant de solde, destinataire hostile au retrait.
- **Backend** : connexion par signature (nonce rejoué, expiré, mauvaise adresse), CSRF, indexation, signalements, vérification d'un avis altéré en base.
- **Démo** : voir `DEMO.md` — un scénario réussi (achat → avis → réponse), plusieurs refus (pas d'achat, double avis, note invalide, commerçant qui s'auto-note, modification par un autre), une modération 2/3, une base modifiée détectée par la page de vérification.

## 14. Hypothèses de confiance et limites

| Limite | Pourquoi | Atténuation |
|--------|----------|-------------|
| Achats fictifs depuis d'autres wallets (attaque Sybil) | Une adresse ne prouve pas une identité | Commission 2 %, cooldown, montant affiché ; non éliminable totalement |
| Le contenu d'un avis peut être faux | La blockchain prouve *qui* a écrit, pas *la vérité* | Droit de réponse, modération |
| Texte public et définitif | Choix D1 | Avertissement avant envoi, masquage possible |
| Les modérateurs (2 sur 3) peuvent s'entendre | Hypothèse de confiance | Décisions publiques, réversibles, texte jamais effacé |
| L'administrateur valide les commerces | Hypothèse de confiance | Il n'a aucun pouvoir sur les avis |
| Le serveur peut tomber ou mentir | Composant centralisé | Le contrat reste lisible directement ; page de vérification |
| Coût en gas du texte | Stockage on-chain | 500 octets max ; en production : réseau de couche 2 |
| Réseau local, ETH de test | Prototype | — |

## 15. Répartition des contributions

| Membre | Partie | Doit savoir expliquer |
|--------|--------|-----------------------|
| **Ayoub Ben Jeddou** | Smart contract + tests du contrat | Règles métier, états, modération par quorum, paiements en retrait, sécurité |
| **Ahmed Ben Salem** | Backend : API, connexion par signature, indexeur, base | Pourquoi l'indexeur est le seul écrivain, sécurité de l'API, vérification |
| **Ala Eddine Karchoud** | Frontend + démonstration | Parcours utilisateur, MetaMask, page de vérification, scénarios de démo |
