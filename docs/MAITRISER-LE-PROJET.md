# Maîtriser TrustReview de A à Z

> Ce document sert à **comprendre chaque partie du projet**, à **savoir montrer le code** qui fait chaque chose, et à **répondre aux questions** de l'enseignante.
> Les liens `fichier:ligne` ouvrent directement la bonne ligne (sur GitHub ou dans l'éditeur).
> Complète [ARCHITECTURE.md](ARCHITECTURE.md) (la conception), [DEMO.md](DEMO.md) (la démo minute par minute) et [GUIDE-SOUTENANCE.md](GUIDE-SOUTENANCE.md) (la répartition entre les membres).
> Pour voir tout cela bouger : [explication-animee.html](explication-animee.html), animation commentée en 15 étapes avec un laboratoire pour calculer de vrais Keccak-256.

## Sommaire

1. [Le projet en 1 minute](#1-le-projet-en-1-minute)
2. [La carte du code](#2-la-carte-du-code)
3. [Où se fait le hash ?](#3-où-se-fait-le-hash-)
4. [Cycle de vie d'un avis](#4-cycle-de-vie-dun-avis)
5. [Cycle de vie de l'argent : achat, remboursement, retrait](#5-cycle-de-vie-de-largent--achat-remboursement-retrait)
6. [Cycle de vie d'un commerce](#6-cycle-de-vie-dun-commerce)
7. [La modération par quorum, pas à pas](#7-la-modération-par-quorum-pas-à-pas)
8. [La connexion par signature (sans mot de passe)](#8-la-connexion-par-signature-sans-mot-de-passe)
9. [L'indexeur : comment la base suit la blockchain](#9-lindexeur--comment-la-base-suit-la-blockchain)
10. [La vérification indépendante et l'audit](#10-la-vérification-indépendante-et-laudit)
11. [Sécurité : chaque attaque et sa parade](#11-sécurité--chaque-attaque-et-sa-parade)
12. [Gas, stockage et choix Solidity](#12-gas-stockage-et-choix-solidity)
13. [Le lien avec les cours, TP et TD](#13-le-lien-avec-les-cours-tp-et-td)
14. [Questions / réponses (50 questions)](#14-questions--réponses)
15. [Démonstrations en direct dans le terminal](#15-démonstrations-en-direct-dans-le-terminal)

---

## 1. Le projet en 1 minute

**Problème.** Sur une plateforme d'avis classique, l'opérateur décide quels avis existent. Il peut supprimer une critique en une ligne SQL, et rien n'empêche un faux avis.

**Solution.** Les règles sont dans un smart contract Ethereum, `TrustReview.sol` :

- **pas d'avis sans paiement réel** via le contrat ;
- **un seul avis par achat** ;
- **aucune fonction pour supprimer un avis** ;
- **une seule modification**, et l'original reste lisible ;
- **modération collective** (2 modérateurs sur 3), publique et réversible.

**Architecture hybride.**

- Le **contrat** fait foi.
- Le **backend** (Express + PostgreSQL) ne fait qu'indexer, chercher et calculer des statistiques. Il **n'a aucune clé** et ne peut rien écrire dans le contrat.
- Le **frontend** (React + MetaMask) fait signer chaque action par le wallet de l'utilisateur. Il peut aussi **relire le contrat directement** pour vérifier que le site ne ment pas.

**Les chiffres.**

- 39 tests du contrat et 30 tests du backend.
- 10 refus rejoués par `npm run demo:refus`.
- Constantes : 2 % de commission, 90 jours pour noter, 7 jours pour modifier, 30 jours de cooldown, 30 jours pour rembourser, 500 octets par avis, quorum de 2 sur 3.

---

## 2. La carte du code

| Je veux montrer… | Fichier |
|------------------|---------|
| Les règles métier (le cœur) | [blockchain/contracts/TrustReview.sol](../blockchain/contracts/TrustReview.sol) |
| Les tests du contrat | [blockchain/test/TrustReview.test.ts](../blockchain/test/TrustReview.test.ts) |
| Le déploiement | [blockchain/scripts/deploy.ts](../blockchain/scripts/deploy.ts) |
| Les données de démo (vraies transactions) | [blockchain/scripts/seed.ts](../blockchain/scripts/seed.ts) |
| Les 10 refus en ligne de commande | [blockchain/scripts/demo-refus.ts](../blockchain/scripts/demo-refus.ts) |
| La mesure du gas | [blockchain/scripts/gas-report.ts](../blockchain/scripts/gas-report.ts) |
| La connexion par signature | [backend/src/services/auth.service.ts](../backend/src/services/auth.service.ts) |
| La session et les rôles lus sur la chaîne | [backend/src/middleware/auth.middleware.ts](../backend/src/middleware/auth.middleware.ts) |
| L'indexeur | [backend/src/chain/indexer/indexer.ts](../backend/src/chain/indexer/indexer.ts) |
| Ce que fait chaque événement en base | [backend/src/chain/indexer/projections.ts](../backend/src/chain/indexer/projections.ts) |
| Toutes les routes de l'API | [backend/src/routes/index.ts](../backend/src/routes/index.ts) |
| Le schéma de la base | [backend/prisma/schema.prisma](../backend/prisma/schema.prisma) |
| Le cycle d'une transaction côté navigateur | [frontend/src/lib/useChainTx.ts](../frontend/src/lib/useChainTx.ts) |
| La lecture directe du contrat | [frontend/src/lib/contract.ts](../frontend/src/lib/contract.ts), [frontend/src/pages/Verify.tsx](../frontend/src/pages/Verify.tsx) |
| L'affichage d'un refus du contrat dans le site | [frontend/src/lib/contract.ts](../frontend/src/lib/contract.ts) (`decodeContractError`), [frontend/src/components/TxStatus.tsx](../frontend/src/components/TxStatus.tsx) |
| Les refus démontrés en direct (site + console) | [docs/DEMO.md](DEMO.md) |

---

## 3. Où se fait le hash ?

### La réponse courte (à dire en premier)

> **Dans TrustReview, on ne hache pas nous-mêmes le texte des avis : on stocke le texte entier on-chain.** C'est un choix délibéré. Avec seulement un hash, on pourrait prouver qu'un avis a existé, mais notre serveur pourrait cacher le texte. Le texte on-chain garantit qu'il ne peut jamais disparaître.
>
> En revanche, **le hachage Keccak-256 est partout**, fait par Ethereum, ethers et MetaMask. On s'appuie sur lui à 7 endroits précis.

### Les 7 endroits où le Keccak-256 intervient

| # | Où | Ce qui est haché | Rôle | Dans notre code |
|---|----|------------------|------|-----------------|
| 1 | **Connexion** | Le message de connexion, avec le préfixe EIP-191 `"\x19Ethereum Signed Message:\n" + longueur` | MetaMask signe ce hash (ECDSA) ; le serveur retrouve l'adresse à partir de la signature | Signature : [frontend/src/lib/auth.ts:41](../frontend/src/lib/auth.ts#L41). Vérification : [backend/src/services/auth.service.ts:68](../backend/src/services/auth.service.ts#L68) (`verifyMessage` recalcule le hash puis retrouve la clé publique) |
| 2 | **Chaque transaction** | La transaction signée | Son identifiant unique `txHash` | Clé d'idempotence de l'indexeur : [indexer.ts:205](../backend/src/chain/indexer/indexer.ts#L205) ; vérification d'appartenance : [tx.service.ts:19-20](../backend/src/services/tx.service.ts#L19) |
| 3 | **Appel d'une fonction** | La signature texte de la fonction | Les 4 premiers octets forment le **sélecteur** : `writeReview(uint256,uint8,string)` → `0xdab80f35` | Fait par ethers quand on appelle `c.writeReview(...)` : [ReviewForm.tsx:43](../frontend/src/components/ReviewForm.tsx#L43) |
| 4 | **Événements** | La signature de l'événement | Devient `topic0` : `ReviewPosted(uint256,uint256,address,uint256,uint8,string)` → `0x0001b617…fa20` | L'indexeur reconnaît chaque événement par ce topic : `contractInterface.parseLog` dans [indexer.ts](../backend/src/chain/indexer/indexer.ts#L198) |
| 5 | **Erreurs personnalisées** | La signature de l'erreur | Code de 4 octets renvoyé quand le contrat refuse : `NotBuyer()` → `0x472e017e` | Décodage : [contract.ts:86](../frontend/src/lib/contract.ts#L86) (`decodeContractError`) |
| 6 | **Stockage des `mapping`** | `clé + numéro d'emplacement` | L'emplacement de `_reviews[5]` est `keccak256(5 . slot)` | Implicite pour chaque `mapping` : [TrustReview.sol:115-126](../blockchain/contracts/TrustReview.sol#L115) |
| 7 | **Adresses** | La clé publique | Une adresse est formée des 20 derniers octets de `keccak256(clé publique)` | Tous les `msg.sender` comparés dans le contrat |

**Valeurs réelles calculées sur notre contrat** (à recalculer en direct, voir §15) :

```
sélecteur writeReview(uint256,uint8,string)   = 0xdab80f35
sélecteur buy(uint256)                        = 0xd96a094a
topic0 ReviewPosted(uint256,uint256,address,uint256,uint8,string)
                                              = 0x0001b61704efa7b8ef3f1a77b4cc31dbb7366ef5f080c6dda6bc382c29fefa20
erreur NotBuyer()                             = 0x472e017e   ← exactement ce que le nœud renvoie quand on note sans achat
erreur SelfPurchase()                         = 0xa113a3fc
```

### Et le hash des blocs ?

Notre « blockchain », c'est le nœud Hardhat local. Ses blocs sont chaînés comme au chapitre 1 : chaque bloc contient le hash du précédent (`parentHash`). Le premier bloc, le genesis #0, a un `parentHash` rempli de zéros.

**Comment se calcule le hash d'un bloc.** Le hash d'un bloc = `keccak256(RLP(en-tête))`. RLP est l'encodage binaire d'Ethereum. On ne hache **que l'en-tête**, pas les transactions elles-mêmes : les transactions sont résumées dans l'en-tête par la racine de leur arbre (`transactionsRoot`), comme la racine de Merkle de Bitcoin au chapitre 2.

**Les champs de l'en-tête :**
- `parentHash` : le chaînage ;
- `stateRoot` : la racine de l'arbre de **tout l'état**, c'est-à-dire les soldes et le stockage de notre contrat, donc les avis ;
- `transactionsRoot` et `receiptsRoot` : les racines des arbres des transactions et de leurs reçus ;
- `logsBloom` : un filtre rapide sur les événements ;
- `number`, `timestamp`, `gasUsed`, `gasLimit`, `baseFeePerGas`, et quelques champs ajoutés par les mises à jour récentes d'Ethereum.

**`npm run blocs`** ([blockchain/scripts/blocs.ts](../blockchain/scripts/blocs.ts)) le montre en direct sur notre chaîne :
1. Le script **recalcule** le hash des blocs et retrouve **exactement** celui du nœud.
2. Il change **un seul octet** du bloc #1 : son hash change complètement (effet d'avalanche), et le bloc #2 ne pointe plus vers lui (**chaîne cassée**). C'est l'effet domino du chapitre 1.
3. Il ouvre le bloc qui contient l'avis n° 1 : transaction, sélecteur `0xdab80f35`, événement, texte décodé.

**Ce que cela garantit pour nos avis.** Le texte d'un avis est dans le stockage du contrat, donc pris en compte par `stateRoot`, et il est aussi dans les données de sa transaction, donc pris en compte par `transactionsRoot`. Modifier un avis passé changerait ces racines, donc le hash du bloc, donc tous les blocs suivants. Sur un vrai réseau, les autres nœuds refuseraient cette chaîne.

**Ce que fait notre indexeur avec les blocs.** Il compare le **hash du bloc genesis** enregistré au déploiement avec celui du nœud. S'ils diffèrent, la chaîne a été redémarrée, et il met l'indexation en pause au lieu d'afficher des données fausses : [indexer.ts:82](../backend/src/chain/indexer/indexer.ts#L82) (`chainLooksSame`).

**Ce qui diffère d'un vrai réseau.** Hardhat crée **un bloc par transaction, instantanément** : c'est l'*automine*, sans preuve de travail ni preuve d'enjeu. Le `nonce` du bloc vaut 0 et la `difficulty` aussi, comme sur l'Ethereum actuel en preuve d'enjeu. Sur Ethereum, un validateur tiré au sort propose un bloc toutes les 12 secondes, les autres l'attestent, et il est finalisé après environ 2 époques (chapitres 4 et 5).

### Si on vous demande « pourquoi pas un hash du texte ? »

| Option | Avantage | Inconvénient |
|--------|----------|--------------|
| **Texte on-chain** (notre choix) | Personne, même nous, ne peut faire disparaître l'avis ; lisible directement dans le contrat | Plus de gas (environ 500 000 gas pour 500 octets), texte public pour toujours |
| Hash on-chain, texte en base | Moins cher ; effaçable (RGPD) | Notre serveur peut cacher le texte : on prouve seulement qu'il a existé |

En production, on garderait le texte on-chain, mais sur une **couche 2**, où le gas coûte beaucoup moins cher.

---

## 4. Cycle de vie d'un avis

### Vue d'ensemble

```
  achat payé ──► [droit d'avis 90 j] ──writeReview──► VISIBLE (version 1)
                                                         │
                       editReview (1 fois, ≤ 7 j) ───────┤──► VISIBLE (version 2, original conservé)
                                                         │
                       replyToReview (commerçant, 1 fois)┤──► réponse attachée
                                                         │
               2 votes « masquer » (modérateurs) ────────┴──► MASQUÉ (raison publique, hors moyenne)
                                                                │
               2 votes « rétablir » ────────────────────────────┴──► VISIBLE
   Aucune transition vers « supprimé ».
```

### Étape 1 : le droit d'avis naît d'un paiement

- Le client clique sur **Acheter** : [ShopPage.tsx:117](../frontend/src/pages/ShopPage.tsx#L117) appelle `c.buy(p.id, { value: prix })`.
- Le contrat vérifie, dans [`buy` (TrustReview.sol:317-339)](../blockchain/contracts/TrustReview.sol#L317) :
  - le produit existe et est actif (ligne 319-320) ;
  - le commerce est `Active` (ligne 322) ;
  - **l'acheteur n'est pas le commerçant** (ligne 323, `SelfPurchase`) ;
  - **le montant est exactement le prix** (ligne 324, `WrongAmount`).
- Il enregistre un `Purchase` (`buyer`, `paidAt`…) et émet `Purchased`. **Cet achat est la preuve qui donne le droit d'avis.**

### Étape 2 : écrire l'avis

- Formulaire : [ReviewForm.tsx](../frontend/src/components/ReviewForm.tsx). On y trouve le compteur d'octets UTF-8 et l'alerte sur les données personnelles ([pii.ts:12](../frontend/src/lib/pii.ts#L12)).
- Le contrat, dans [`writeReview` (TrustReview.sol:367-404)](../blockchain/contracts/TrustReview.sol#L367), vérifie **dans cet ordre** :

| Ligne | Vérification | Erreur |
|-------|--------------|--------|
| 372 | l'achat existe | `PurchaseNotFound` |
| 373 | **`msg.sender` est l'acheteur** | `NotBuyer` |
| 374 | cet achat n'a pas déjà d'avis | `AlreadyReviewed` |
| 375 | moins de 90 jours depuis l'achat | `ReviewWindowClosed` |
| 376 | note entre 1 et 5 | `InvalidRating` |
| 377 | commentaire de 500 octets au plus | `InvalidText` |
| 380-383 | 30 jours depuis le dernier avis de ce wallet sur ce commerce | `ReviewCooldown(date)` |

- Puis il écrit l'avis (lignes 385-396) et met à jour la moyenne du commerce (lignes 398-401 : `reviewCount`, `visibleCount`, `ratingSum`). Il émet ensuite `ReviewPosted`, ligne 403.
- **Le remboursement ne retire jamais ce droit** : le test [TrustReview.test.ts:211](../blockchain/test/TrustReview.test.ts#L211) (« no buying silence ») le vérifie.

### Étape 3 : la base suit

- Le navigateur annonce la transaction : [useChainTx.ts:85](../frontend/src/lib/useChainTx.ts#L85) (`POST /transactions`).
- Le backend vérifie qu'elle vise notre contrat et vient du bon wallet ([tx.service.ts:14-23](../backend/src/services/tx.service.ts#L14)), puis lance l'indexeur.
- L'indexeur applique `ReviewPosted` : [projections.ts:105](../backend/src/chain/indexer/projections.ts#L105). Il crée l'avis en base, met à jour les compteurs et notifie le commerçant.

### Étape 4 : modification unique

[`editReview` (TrustReview.sol:407-428)](../blockchain/contracts/TrustReview.sol#L407) :

- vérifications : auteur (410), version 1 (411), moins de 7 jours (412), avis non masqué (413) ;
- **copie l'original** dans `originalRating` et `originalComment` (420-421), puis passe en version 2 (424) ;
- corrige la moyenne : `ratingSum = ratingSum - ancienne note + nouvelle note` (418) ;
- l'interface propose « Voir la version d'origine » : [ReviewCard.tsx](../frontend/src/components/ReviewCard.tsx).

### Étape 5 : réponse du commerçant

[`replyToReview` (TrustReview.sol:431-441)](../blockchain/contracts/TrustReview.sol#L431) : réservé au propriétaire du commerce (434), une seule fois (435), entre 1 et 500 octets (436).

### Étape 6 : masquage ou rétablissement

Voir le §7. Masquer retire la note de la moyenne (483-485), mais **le texte reste dans le contrat**. L'API ne le diffuse plus ([dto/index.ts:53-54](../backend/src/dto/index.ts#L53)), mais la page *Vérifier* peut toujours le lire.

### Ce qui n'existe pas

Il n'y a aucune fonction `delete`, `remove` ni de réécriture de l'avis d'un autre, et pas de proxy pour remplacer le code. C'est vérifié par le test [TrustReview.test.ts:292](../blockchain/test/TrustReview.test.ts#L292) (« has no way to delete a review »), et on le montre en direct en listant les fonctions du contrat dans la console Hardhat (§15).

### Les données d'un avis (struct `Review`)

`purchaseId`, `shopId`, `author`, `rating`, `version`, `originalRating`, `createdAt`, `editedAt`, `repliedAt`, `comment`, `originalComment`, `reply`.

Son état de modération est stocké à part, dans `_moderation[id][Review]` et `_moderation[id][Reply]`. Ainsi, l'avis et la réponse se modèrent indépendamment.

---

## 5. Cycle de vie de l'argent : achat, remboursement, retrait

### Le principe : pull payment (paiement « en retrait »)

**Aucune fonction n'envoie d'ETH pendant un achat ou un remboursement.** Le contrat **crédite des soldes**, et chacun **retire** quand il veut.

| Moment | Code | Effet |
|--------|------|-------|
| Achat de 0,01 ETH | [TrustReview.sol:326-328](../blockchain/contracts/TrustReview.sol#L326) | `fee = 0,01 × 200 / 10000 = 0,0002` ; le commerçant est crédité de 0,0098 et la commission de 0,0002 |
| Remboursement | [`refund` (345-362)](../blockchain/contracts/TrustReview.sol#L345) | Le client est crédité de **100 %** du montant. Le commerçant paie depuis son solde (ligne 358) et complète avec `msg.value` si besoin (la plateforme garde sa commission). Délai : 30 jours |
| Retrait | [`withdraw` (500-507)](../blockchain/contracts/TrustReview.sol#L500) | Lit le solde → **le remet à zéro (503)** → envoie (504) → `nonReentrant` |
| Commission | [`withdrawFees` (509-517)](../blockchain/contracts/TrustReview.sol#L509) | Réservé à l'admin, même schéma |

**Pourquoi ce choix ?**

1. Si l'envoi d'ETH échouait pendant `buy` (un destinataire qui refuse l'ETH), l'achat échouerait aussi. Avec le pull, **un destinataire hostile ne bloque que lui-même** (test [TrustReview.test.ts:427](../blockchain/test/TrustReview.test.ts#L427)).
2. Ordre *vérifier → mettre à jour → transférer* et `nonReentrant` : une **réentrance** est impossible (test [TrustReview.test.ts:442](../blockchain/test/TrustReview.test.ts#L442)).
3. **Invariant** toujours vrai : `solde du contrat = Σ pendingWithdrawals + accruedFees` (test [TrustReview.test.ts:458](../blockchain/test/TrustReview.test.ts#L458)).

**Pourquoi `msg.value == prix` exactement ?** Si le commerçant modifie le prix pendant que le client paie, la transaction échoue (`WrongAmount`) au lieu de prélever un autre montant.

---

## 6. Cycle de vie d'un commerce

```
applyShop (commerçant) ──► PENDING ──approveShop (admin)──► ACTIVE ◄──reinstateShop── SUSPENDED
                               └──rejectShop (admin)──► REJECTED        └──suspendShop──┘
```

- Toutes les transitions passent par [`_moveShop` (TrustReview.sol:572)](../blockchain/contracts/TrustReview.sol#L572), qui vérifie l'état de départ (`WrongShopStatus`).
- **Pourquoi une validation par l'admin ?** Pour éviter les faux commerces et l'usurpation d'une enseigne.
- **Suspendu** : plus aucun achat possible (`buy` exige `Active`, ligne 322), mais **les avis restent possibles**, car `writeReview` ne vérifie pas le statut du commerce. Suspendre ne doit pas servir à bloquer les critiques.
- **L'admin ne peut pas renoncer à son rôle** : [`renounceOwnership` (520)](../blockchain/contracts/TrustReview.sol#L520). Sans admin, plus aucun commerce ne pourrait être validé. Le transfert du rôle se fait en 2 étapes (`Ownable2Step` d'OpenZeppelin).

---

## 7. La modération par quorum, pas à pas

Code : [`_vote` (TrustReview.sol:458-495)](../blockchain/contracts/TrustReview.sol#L458).

**Les acteurs.** Trois modérateurs `immutable` sont fixés dans le constructeur ([lignes 106-108](../blockchain/contracts/TrustReview.sol#L106) et [225](../blockchain/contracts/TrustReview.sol#L225)). L'admin **ne peut pas** les changer.

**Le mécanisme des tours (`round`).** Chaque contenu (un avis ou une réponse) a une structure `Moderation { hidden, votes, round, reason }`. Les votes sont comptés **par tour** : `_voted[avis][cible][round][modérateur]`.

| Action | Contrôle | État après |
|--------|----------|------------|
| M1 vote « masquer » | pas déjà dans cet état (465), pas déjà voté ce tour (466), pas l'auteur ni le commerçant (462) | `votes = 1`, toujours visible |
| M1 revote | `AlreadyVoted` | inchangé |
| M2 vote « masquer » | quorum atteint (472) | `hidden = true`, `votes = 0`, **`round` + 1** (475-478) ; moyenne recalculée (483-485) ; événement `ContentHidden` |
| M3 vote « rétablir » | nouveau tour, donc M3 peut voter | `votes = 1` |
| M1 vote « rétablir » | quorum | `hidden = false`, `round` + 1, `ContentRestored` |

**Pourquoi des tours ?** Après une décision, les votes repartent à zéro pour la décision inverse : M1 peut voter « masquer » puis, plus tard, « rétablir ».

**Pourquoi ce mécanisme rappelle le PBFT (chapitre 5) ?** Un quorum de 2 sur 3 empêche qu'un seul acteur décide. C'est le même principe que le quorum 2f + 1 avec f = 1, mais ici il s'applique à une décision métier, pas au consensus du réseau.

**Côté site.** Les signalements sont **hors chaîne** (gratuits, filtrables) : [review.service.ts:35](../backend/src/services/review.service.ts#L35). La file de modération lit **en direct** sur le contrat le nombre de votes et « ai-je déjà voté » : [moderation.service.ts:14](../backend/src/services/moderation.service.ts#L14). Les contenus masqués y restent, pour permettre un vote « rétablir ».

---

## 8. La connexion par signature (sans mot de passe)

| Étape | Où | Détail |
|-------|----|--------|
| 1. Demander un message | `POST /auth/nonce` → [auth.service.ts:49](../backend/src/services/auth.service.ts#L49) | Nonce aléatoire de 128 bits (ligne 51). Message lié au **domaine**, à l'**adresse**, au **chain ID**, à la date et à une **expiration de 5 minutes** ([buildSignInMessage, ligne 31](../backend/src/services/auth.service.ts#L31)). Stocké en base |
| 2. Signer | [frontend/src/lib/auth.ts:41](../frontend/src/lib/auth.ts#L41) | `signMessage` (personal_sign) : gratuit, aucune transaction |
| 3. Vérifier | [auth.service.ts:60-90](../backend/src/services/auth.service.ts#L60) | Retrouve le signataire avec `verifyMessage` (ligne 68) et le compare à l'adresse annoncée. **Brûle le nonce de façon atomique** (ligne 77) : impossible de rejouer le même message |
| 4. Session | ligne 83 | JWT signé HS256 dans un cookie **`httpOnly`** (illisible en JavaScript) et **`SameSite=Lax`** ; la table `Session` permet une vraie déconnexion (révocation) |
| 5. Rôles | [auth.middleware.ts:37 et 48](../backend/src/middleware/auth.middleware.ts#L37) | Admin = `owner()` du contrat, modérateur = `isModerator()` : **relus sur la chaîne** à chaque requête protégée |

**Avantages.**

- Aucun mot de passe ni email stocké, donc rien à voler.
- On utilise la même clé que celle qui signe les transactions.
- Les tests ([auth.test.ts](../backend/test/auth.test.ts)) couvrent le nonce rejoué, le message expiré, le mauvais signataire et le cookie `httpOnly`.

---

## 9. L'indexeur : comment la base suit la blockchain

Code : [backend/src/chain/indexer/indexer.ts](../backend/src/chain/indexer/indexer.ts).

1. **Boucle** toutes les 2 secondes, plus une synchronisation immédiate quand le navigateur annonce une transaction.
2. **Nouveau déploiement ?** Si l'adresse dans `deployment.json` change, il repart de zéro sans redémarrer l'API : [indexer.ts:88](../backend/src/chain/indexer/indexer.ts#L88) et `init()` à la [ligne 57](../backend/src/chain/indexer/indexer.ts#L57).
3. **Chaîne redémarrée ?** Il compare le hash du bloc genesis et vérifie que le code du contrat est toujours là ([ligne 82](../backend/src/chain/indexer/indexer.ts#L82)). Si non, il passe en `CHAIN_RESET` et s'arrête.
4. **Lecture** : `getLogs` par lots de 2 000 blocs à partir d'un **curseur** enregistré en base (`SyncState`, [ligne 115](../backend/src/chain/indexer/indexer.ts#L115)).
5. **Écriture** : une seule transaction SQL par lot (événements + projections + curseur), sous un **verrou PostgreSQL** (`pg_advisory_xact_lock`, [ligne 126](../backend/src/chain/indexer/indexer.ts#L126)).
6. **Idempotence** : un événement est identifié par `(chainId, txHash, logIndex)`. S'il est déjà en base, il est ignoré ([ligne 205](../backend/src/chain/indexer/indexer.ts#L205)). Synchroniser deux fois ne change rien (testé).
7. **Effet de chaque événement** : [projections.ts](../backend/src/chain/indexer/projections.ts), un `case` par événement. Les règles reproduisent exactement celles du contrat.
8. **Reconstruction** : `npm run indexer:rebuild` efface et rejoue tous les événements ([ligne 142](../backend/src/chain/indexer/indexer.ts#L142)) en gardant les données hors chaîne (descriptions, logos, signalements).

**Bug trouvé et corrigé pendant les tests.** ethers garde le numéro du dernier bloc en cache pendant un court instant. L'indexeur pouvait donc « rater » une transaction tout juste minée. Il lit maintenant `eth_blockNumber` directement : [indexer.ts:184](../backend/src/chain/indexer/indexer.ts#L184).

---

## 10. La vérification indépendante et l'audit

- **Page « Vérifier un avis »** : [Verify.tsx](../frontend/src/pages/Verify.tsx).
  - Le navigateur appelle `getReview`, `getModeration` et `getPurchase` **directement sur le nœud** (ligne 78). Il utilise **sa propre copie de l'adresse du contrat** ([contract.ts:12](../frontend/src/lib/contract.ts#L12)), écrite au déploiement, sans la demander à notre API.
  - Il compare ensuite champ par champ avec ce que l'API affiche (ligne 114).
- **Côté serveur** : [`verifyReview` (review.service.ts:57)](../backend/src/services/review.service.ts#L57) fait la même comparaison, et l'**audit admin** [`audit` (admin.service.ts:45)](../backend/src/services/admin.service.ts#L45) compare tous les commerces et tous les avis.
- **Démonstration.**
  1. Modifier la base à la main (§15).
  2. *Vérifier* l'avis : **les écarts sont détectés**.
  3. Lancer `npm run indexer:rebuild` : tout est réparé (testé dans [flow.test.ts](../backend/test/flow.test.ts)).

---

## 11. Sécurité : chaque attaque et sa parade

| Attaque | Parade | Code | Test |
|---------|--------|------|------|
| Faux avis sans achat | `NotBuyer` | [sol:373](../blockchain/contracts/TrustReview.sol#L373) | `refuses a review without purchase…` |
| Le commerçant s'auto-note | `SelfPurchase` | [sol:323](../blockchain/contracts/TrustReview.sol#L323) | `forbids the merchant from buying…` |
| Avalanche d'avis d'un même wallet | cooldown de 30 jours | [sol:380-383](../blockchain/contracts/TrustReview.sol#L380) | ligne 267 |
| Achats fictifs depuis d'autres wallets (Sybil) | commission de 2 %, cooldown, montant affiché (**limite assumée**) | [sol:326](../blockchain/contracts/TrustReview.sol#L326) | invariant |
| Réécrire l'histoire | 1 seule modification, original conservé | [sol:411, 420-421](../blockchain/contracts/TrustReview.sol#L411) | `allows one edit…` |
| Supprimer une critique | pas de fonction de suppression, pas de proxy | — | ligne 292 |
| Censure par un seul modérateur | quorum de 2 sur 3 | [sol:472](../blockchain/contracts/TrustReview.sol#L472) | ligne 335 |
| L'admin nomme des modérateurs complaisants | modérateurs `immutable` | [sol:106-108](../blockchain/contracts/TrustReview.sol#L106) | `sets the admin and three fixed moderators` |
| Un modérateur juge son propre avis ou commerce | `ConflictOfInterest` | [sol:462](../blockchain/contracts/TrustReview.sol#L462) | `prevents a moderator…` |
| Acheter le silence par un remboursement | le remboursement ne touche pas aux avis | [sol:345](../blockchain/contracts/TrustReview.sol#L345) | ligne 211 |
| Bloquer un critique en suspendant le commerce | les avis restent possibles si suspendu | [sol:367](../blockchain/contracts/TrustReview.sol#L367) | `still accepts reviews when the shop is suspended` |
| Réentrance au retrait | CEI + `nonReentrant` | [sol:500-504](../blockchain/contracts/TrustReview.sol#L500) | ligne 442 |
| Destinataire qui refuse l'ETH | pull payment | [sol:327](../blockchain/contracts/TrustReview.sol#L327) | ligne 427 |
| Changement de prix pendant l'achat | `msg.value == price` | [sol:324](../blockchain/contracts/TrustReview.sol#L324) | `rejects a wrong amount…` |
| Rejeu d'une signature de connexion | nonce brûlé atomiquement + expiration | [auth.service.ts:77](../backend/src/services/auth.service.ts#L77) | `refuses a replayed nonce` |
| Usurper un rôle via le frontend | rôles relus sur la chaîne | [auth.middleware.ts:37](../backend/src/middleware/auth.middleware.ts#L37) | `reads admin and moderator roles…` |
| Annoncer la transaction de quelqu'un d'autre | `from == session` et `to == contrat` | [tx.service.ts:19-20](../backend/src/services/tx.service.ts#L19) | `refuses someone else's transaction…` |
| CSRF | en-tête obligatoire + `SameSite` + CORS | [security.middleware.ts:13](../backend/src/middleware/security.middleware.ts#L13) | `requires the CSRF header…` |
| Faux fichier image (script) | type vérifié par les octets | [shop.service.ts:88](../backend/src/services/shop.service.ts#L88) | `rejects a disguised file` |
| Base de données falsifiée | page *Vérifier*, audit, reconstruction | §10 | `detects a tampered database` |
| Données personnelles dans un avis | alerte avant l'envoi, masquage possible | [pii.ts](../frontend/src/lib/pii.ts) | — |

---

## 12. Gas, stockage et choix Solidity

### Gas mesuré sur notre contrat

Commande : `npm --prefix blockchain run gas:report`. Le coût est calculé à 10 gwei, à titre indicatif.

| Fonction | Gas utilisé | Coût à 10 gwei |
|----------|------------:|---------------:|
| Déploiement | 3 456 007 | 0,0346 ETH |
| `applyShop` | 140 475 | 0,0014 ETH |
| `approveShop` | 30 717 | 0,0003 ETH |
| `addProduct` | 95 205 | 0,0010 ETH |
| `buy` | 163 163 | 0,0016 ETH |
| `writeReview` sans commentaire | 149 125 | 0,0015 ETH |
| `writeReview` 100 octets | 226 364 | 0,0023 ETH |
| `writeReview` 500 octets | **502 077** | 0,0050 ETH |
| `editReview` 100 octets | 201 055 | 0,0020 ETH |
| `replyToReview` 100 octets | 150 376 | 0,0015 ETH |
| `voteHide` (1er vote) | 78 093 | 0,0008 ETH |
| `voteHide` (quorum atteint) | 71 033 | 0,0007 ETH |
| `refund` | 61 174 | 0,0006 ETH |
| `withdraw` | 32 482 | 0,0003 ETH |

**À retenir.** Le texte coûte cher parce qu'on écrit de nouveaux emplacements de stockage de 32 octets. Passer de 100 à 500 octets ajoute environ 275 000 gas. C'est la raison de la limite de 500 octets, et de l'idée de passer sur une **couche 2** en production.

### Choix Solidity (à savoir justifier)

| Choix | Pourquoi |
|-------|----------|
| `string calldata` dans les paramètres | Lecture directe des données de l'appel, sans copie en mémoire : moins de gas |
| `storage` pour modifier une struct (`Review storage r = …`) | Modifie l'état en place ; `memory` serait une copie perdue |
| Types `uint64`, `uint128`, `uint8` dans les structs | Plusieurs champs tiennent dans un seul emplacement de 32 octets : moins de gas |
| Erreurs personnalisées (`error NotBuyer()`) | Moins de gas qu'un `require` avec un texte ; décodables par l'interface |
| `immutable` pour les modérateurs | Valeur gravée dans le bytecode au déploiement : impossible à modifier, et lecture bon marché |
| `constant` pour les délais | Gravé à la compilation, aucun stockage |
| Moyenne × 100 (`averageRating` renvoie 425 pour 4,25) | Solidity n'a pas de nombres à virgule |
| Identifiants à partir de 1 | `0` signifie « n'existe pas » (`pu.reviewId == 0` = pas encore noté) |
| `Ownable2Step` (OpenZeppelin) | Le nouvel admin doit accepter : pas de perte du rôle sur une faute de frappe |
| `ReentrancyGuard` | Protection explicite des fonctions qui envoient de l'ETH |
| Pas de proxy | Le code ne peut pas être remplacé : la règle « pas de suppression » est définitive |
| Événements avec `indexed` | Filtrage rapide par commerce, auteur ou acheteur avec `getLogs` |

---

## 13. Le lien avec les cours, TP et TD

| Notion du cours | Où on la retrouve dans TrustReview |
|-----------------|-------------------------------------|
| **CH1** : confiance sans tiers, registre immuable, ajout seulement | Aucun avis supprimable ; la base n'est qu'une copie du registre |
| **CH1** : intermédiaires (banques, notaires) | La plateforme d'avis est l'intermédiaire qu'on contourne |
| **CH2** : fonctions de hachage (Keccak-256) | §3 : sélecteurs, topics, erreurs, adresses, stockage, transactions |
| **CH2** : signature numérique ECDSA (authenticité, non-répudiation) | Connexion par signature (§8) ; chaque transaction est signée par MetaMask ; un avis signé ne peut pas être renié |
| **CH3** : wallet, clé privée / publique / adresse | MetaMask garde la clé ; le serveur n'en a aucune |
| **CH3** : confirmations, réorganisation | `CONFIRMATIONS` configurable dans l'indexeur |
| **CH4** : EVM, gas, EOA vs Contract Account | Les utilisateurs sont des EOA, `TrustReview` est un compte de contrat ; gas mesuré au §12 ; une transaction refusée consomme du gas |
| **CH4** : `msg.sender`, contrôle d'accès, `require` / revert | Chaque fonction ; erreurs nommées |
| **CH4** : réentrance (vérifier → mettre à jour → appeler) | `withdraw` (§5), testé |
| **CH4** : un contrat ne se déclenche pas seul | Les délais (90 j, 7 j, 30 j) sont vérifiés **au moment de l'appel** avec `block.timestamp` ; aucune tâche automatique |
| **CH4** : oracle / monde réel | Limite assumée : la blockchain prouve qui a écrit, pas que l'avis est vrai |
| **CH4** : exercice séquestre RentChain | Notre `refund` et le pull payment vont plus loin (ce n'est pas un séquestre) |
| **CH5** : attaque Sybil | Achats fictifs depuis d'autres wallets : rendus coûteux, limite assumée |
| **CH5** : quorum 2f + 1 du PBFT | Modération 2 sur 3 (§7) |
| **CH5 / TD** : « une blockchain est-elle nécessaire ? » (exercice 5.3) | Oui, car le problème est la confiance envers l'opérateur |
| **CH6** : permissionné vs public, Fabric | Justification du choix d'Ethereum public (question au §14) |
| **CH6** : événements, registre + état courant (world state) | Événements → indexeur ; base = état courant reconstructible |
| **TP3** : struct, mapping, modifier `onlyOwner`, events, `payable`, `msg.value` | Tout le contrat (`onlyModerator`, `onlyShopOwner`, `onlyOwner`, `buy` payable) |
| **TP4** : `approve` / `transferFrom`, OpenZeppelin `Ownable` | On utilise `Ownable2Step` d'OpenZeppelin ; pas de token : il n'aurait aucune utilité ici (le cahier des charges dit « aucun token si le sujet ne le justifie pas ») |

---

## 14. Questions / réponses

### Sur le hachage et la cryptographie

**1. Où se fait le hash ?** Voir le §3. Nous ne hachons pas le texte, nous le stockons entier on-chain. Le Keccak-256 intervient pour la signature de connexion ([auth.service.ts:68](../backend/src/services/auth.service.ts#L68)), le `txHash` utilisé comme clé par l'indexeur ([indexer.ts:205](../backend/src/chain/indexer/indexer.ts#L205)), les sélecteurs de fonctions, les topics d'événements, les codes d'erreur ([contract.ts:86](../frontend/src/lib/contract.ts#L86)), les emplacements des `mapping` et les adresses.

**2. Montrez un hash réel.** `NotBuyer()` donne `0x472e017e` : c'est exactement ce que le nœud renvoie quand on note sans achat. Recalcul en direct au §15.

**3. Pourquoi Keccak-256 et pas SHA-256 ?** C'est la fonction de hachage d'Ethereum (une variante de SHA-3, chapitre 2). Bitcoin utilise SHA-256. Attention : le Keccak-256 d'Ethereum n'est pas exactement le SHA3-256 standardisé (le remplissage diffère).

**4. Comment le serveur sait-il que c'est bien moi qui me connecte ?** La signature ECDSA permet de retrouver la clé publique, donc l'adresse. Seul le détenteur de la clé privée peut produire une signature qui donne votre adresse.

**5. Qu'est-ce qu'un nonce et pourquoi ?** Un nombre aléatoire à usage unique dans le message signé. Sans lui, un message signé intercepté pourrait être rejoué pour se connecter à votre place.

### Sur le contrat

**6. Cycle de vie d'un avis ?** Voir le §4 : achat, écriture (7 vérifications), modification unique, réponse, masquage ou rétablissement. Jamais supprimé.

**7. Comment le contrat sait-il que j'ai acheté ?** `buy` enregistre un `Purchase` avec `buyer = msg.sender`. `writeReview` vérifie que `msg.sender` est cet acheteur ([sol:373](../blockchain/contracts/TrustReview.sol#L373)).

**8. Peut-on noter deux fois ?** Pas le même achat (`AlreadyReviewed`). Pour un nouvel achat dans le même commerce, il faut attendre 30 jours (`ReviewCooldown`).

**9. Comment est calculée la moyenne ?** Le contrat tient `ratingSum` et `visibleCount` et les met à jour à chaque avis, modification ou décision de modération. `averageRating` renvoie `ratingSum × 100 / visibleCount` ([sol:563](../blockchain/contracts/TrustReview.sol#L563)).

**10. Que se passe-t-il quand un avis est masqué ?** Sa note sort de la moyenne et le site n'affiche plus le texte. Mais le texte reste dans le contrat, lisible par `getReview` et par la page *Vérifier*.

**11. Pourquoi « masquer » et pas « supprimer » ?** Supprimer donnerait à quelqu'un le pouvoir de censurer, ce qui est exactement le problème qu'on résout. Masquer est collectif, motivé, public et réversible.

**12. Les modérateurs peuvent-ils s'entendre ?** Oui, 2 sur 3 : c'est une hypothèse de confiance, comme le quorum en PBFT. Leurs décisions sont publiques, attribuées et réversibles, et elles ne détruisent rien.

**13. Que fait l'admin, exactement ?** Il valide, refuse, suspend ou réactive les commerces et retire la commission. **Rien d'autre** : aucune fonction ne lui donne de pouvoir sur un avis.

**14. Pourquoi un `modifier` ?** Pour factoriser un contrôle d'accès réutilisé (`onlyModerator`, `onlyShopOwner`, `onlyOwner`), comme `onlyOwner` au TP3.

**15. Que se passe-t-il après 90 jours ?** Rien d'automatique : un contrat ne se déclenche jamais seul. La règle est vérifiée **au moment où quelqu'un appelle** `writeReview`, avec `block.timestamp` (`ReviewWindowClosed`).

**16. Peut-on modifier le contrat après déploiement ?** Non : pas de proxy. Pour changer une règle, il faudrait déployer un nouveau contrat, et les anciens avis resteraient dans l'ancien.

**17. Pourquoi pas de token ERC-20 ou de NFT ?** Ils n'apporteraient rien au problème. Le cahier des charges le dit : « aucun token ERC-20 ou NFT n'est obligatoire si le sujet ne le justifie pas ».

**18. Pourquoi un remboursement ne supprime-t-il pas le droit d'avis ?** Sinon un commerçant pourrait rembourser chaque client mécontent pour l'empêcher de noter (« acheter le silence »).

**19. Qui paie le remboursement ?** Le commerçant rend **100 %** au client, depuis ses gains et avec un complément en `msg.value` si besoin. La plateforme garde ses 2 %.

**20. Que se passe-t-il si deux modérateurs votent en même temps ?** Les transactions sont ordonnées dans des blocs (chapitre 1). L'une passe en premier et atteint le quorum ; la seconde est refusée (`AlreadyInState`) ou compte pour le tour suivant. Aucune incohérence possible.

### Sur l'argent et la sécurité

**21. Où est l'argent ?** Dans le contrat, avec des soldes par adresse (`pendingWithdrawals`) et la commission (`accruedFees`). Chacun retire le sien avec `withdraw`.

**22. Qu'est-ce qu'une attaque par réentrance et comment l'évitez-vous ?** Un contrat malveillant rappelle `withdraw` pendant qu'on lui envoie l'ETH, avant que son solde soit remis à zéro. Notre parade : remise à zéro **avant** l'envoi ([sol:503](../blockchain/contracts/TrustReview.sol#L503)) et `nonReentrant`. C'est testé avec un faux contrat attaquant ([RejectingReceiver.sol](../blockchain/contracts/test/RejectingReceiver.sol)).

**23. Une transaction refusée coûte-t-elle quelque chose ?** Oui, si elle est minée : l'état est annulé, mais le gas consommé est payé (chapitre 4). Dans le site, MetaMask simule d'abord la transaction et rien n'est envoyé. Dans la console, une vraie transaction refusée est minée avec le statut 0 et coûte environ 24 800 gas, sans créer d'avis (§15).

**24. Pourquoi le serveur n'a-t-il aucune clé ?** S'il en avait une, il deviendrait un point d'attaque et un tiers de confiance. Toutes les actions sont signées par l'utilisateur dans MetaMask.

**25. Comment empêchez-vous qu'on se fasse passer pour l'admin auprès de l'API ?** Le rôle n'est jamais pris dans la requête ni dans la session : il est relu sur le contrat (`owner()`, `isModerator()`) à chaque requête protégée.

### Sur le backend et la base

**26. À quoi sert le backend si tout est on-chain ?** Au confort : recherche, filtres et tri, statistiques, logos et descriptions, signalements, notifications. Lire chaque avis sur la chaîne à chaque affichage serait lent.

**27. Qui écrit dans la base ?** Pour les données issues de la chaîne, **uniquement l'indexeur**. Aucune route de l'API ne peut écrire « avis », « achat » ou « masqué ».

**28. Et si la base est piratée ou modifiée ?** La page *Vérifier* et l'audit le détectent, puis `npm run indexer:rebuild` reconstruit tout depuis les événements (démontré en direct).

**29. Que se passe-t-il si le navigateur se ferme juste après une transaction ?** L'indexeur retrouve l'événement seul à sa prochaine passe (2 secondes) : il ne dépend pas de l'annonce du navigateur.

**30. Comment éviter de traiter deux fois le même événement ?** Grâce à la clé unique `(chainId, txHash, logIndex)` : l'événement est ignoré s'il existe déjà.

**31. Pourquoi PostgreSQL et Prisma ?** Pour les requêtes riches (tri par moyenne en SQL, filtres) et le typage TypeScript généré. Le schéma est dans [schema.prisma](../backend/prisma/schema.prisma).

**32. Que signifie « projection » ?** Une vue de l'état courant calculée à partir de l'historique des événements, comme le *world state* calculé depuis la blockchain dans Hyperledger Fabric (chapitre 6).

### Sur le frontend

**33. Comment le site parle-t-il au contrat ?** Avec ethers.js et l'ABI. MetaMask (`BrowserProvider`) signe les écritures, et un `JsonRpcProvider` direct sert aux lectures de vérification.

**34. Qu'est-ce que l'ABI ?** La description des fonctions, événements et erreurs du contrat (générée à la compilation, chapitre 4). Elle permet d'encoder les appels et de décoder les résultats. Le script de déploiement la copie dans le backend et le frontend.

**35. Comment affichez-vous le nom de l'erreur quand le contrat refuse ?** On lit le code d'erreur sur 4 octets et on le décode avec l'ABI ([contract.ts:86](../frontend/src/lib/contract.ts#L86)). Si la transaction a déjà été minée, on rejoue l'appel sur le bloc précédent pour récupérer l'erreur ([useChainTx.ts:110](../frontend/src/lib/useChainTx.ts#L110)).

**36. Pourquoi « Envoyée » n'est-il jamais affiché comme un succès ?** Une transaction peut être annulée par le contrat après avoir été minée. On attend le reçu avec `status = 1` ([useChainTx.ts:75](../frontend/src/lib/useChainTx.ts#L75)).

**37. Pourquoi compter en octets et pas en caractères ?** Le contrat limite `bytes(comment).length`. En UTF-8, « é » occupe 2 octets : l'interface compte comme le contrat ([format.ts:38](../frontend/src/lib/format.ts#L38)).

### Sur les choix de conception

**38. Pourquoi une blockchain et pas une base de données ?** Parce que le problème est la confiance envers l'opérateur. Si l'opérateur était fiable, une base suffirait (TD, exercice 5.3).

**39. Pourquoi Ethereum et pas Hyperledger Fabric ?** Fabric convient à un consortium d'organisations identifiées (chapitre 6). Ici, les participants sont des clients anonymes, et l'intérêt est justement que l'opérateur ne contrôle pas le registre.

**40. Pourquoi un réseau local ?** Le cahier des charges l'autorise (Hardhat), avec de l'ETH de test uniquement. On peut tout reproduire avec 4 commandes. En production : un testnet public, puis une couche 2.

**41. Quel consensus utilise votre prototype ?** Le nœud Hardhat mine instantanément, sans consensus réel. Sur Ethereum, ce serait la preuve d'enjeu (validateurs, attestations, finalité après environ 2 époques, chapitre 5).

**42. Pourquoi une commission de 2 % ?** C'est un modèle économique réaliste, et cela rend coûteux chaque achat fictif destiné à s'auto-noter.

**43. Pourquoi 90, 7 et 30 jours ?** Ce sont des valeurs réalistes : un avis porte sur une expérience récente, on peut corriger une faute rapidement, et on évite l'empilement d'avis. Ce sont des constantes, faciles à ajuster avant un déploiement.

**44. Pourquoi une connexion sans mot de passe ?** Moins de données personnelles, rien à voler, et c'est la même identité que celle qui signe les transactions.

### Sur les limites

**45. Quelles sont les limites ?**

- Achats fictifs depuis d'autres wallets (attaque Sybil).
- La blockchain prouve qui a écrit, pas que l'avis est vrai.
- Le texte est public et définitif.
- Les modérateurs et l'admin restent des hypothèses de confiance.
- Le stockage du texte coûte du gas.
- Prototype en réseau local.

**46. Comment empêcher vraiment les faux achats ?** Avec une identité vérifiée (KYC, attestations), au prix de la vie privée. Ou avec une réputation des wallets (ancienneté, volume d'achats) pour pondérer les avis.

**47. Et le RGPD (droit à l'effacement) ?** C'est la tension du stockage on-chain : on ne peut pas effacer. Notre parade : avertir avant l'envoi et masquer. Une version conforme stockerait le texte hors chaîne et seulement son hash on-chain.

**48. Que se passe-t-il si votre serveur disparaît ?** Les avis restent dans le contrat. N'importe qui peut les lire et reconstruire une base depuis les événements.

**49. Qu'avez-vous appris / quelle difficulté ?** Exemples concrets :

- le cache du numéro de bloc d'ethers, qui faisait rater des transactions à l'indexeur ;
- le contenu masqué qui ne pouvait plus être rétabli depuis l'interface ;
- le compte en octets UTF-8 des textes ;
- le choix entre texte on-chain et hash.

**50. Comment avez-vous testé ?**

- 39 tests du contrat : chaque règle dans le cas réussi et dans le cas refusé, avec avance du temps pour les délais.
- 30 tests du backend contre un vrai nœud Hardhat et une vraie base de test.
- Une démonstration bout à bout dans le navigateur.
- `npm run demo:refus` pour les 10 refus.

---

## 15. Démonstrations en direct dans le terminal

**Recalculer un hash devant le jury** (dans le dossier `blockchain/`) :

```bash
npx hardhat console --network localhost
```

```js
ethers.id("NotBuyer()").slice(0, 10)                          // '0x472e017e'
ethers.id("writeReview(uint256,uint8,string)").slice(0, 10)   // '0xdab80f35'
ethers.id("ReviewPosted(uint256,uint256,address,uint256,uint8,string)")
```

**Lire un avis directement dans le contrat** (même console). Ces lignes chargent l'adresse du contrat sans `require`, que la console de Node 24 refuse de mélanger avec `await` :

```js
const { address } = JSON.parse((await import("node:fs")).readFileSync("../backend/src/chain/deployment.json", "utf8"))
const tr = await ethers.getContractAt("TrustReview", address)
await tr.getReview(1)          // auteur, note, texte, version, réponse…
await tr.averageRating(1)      // 400 = 4,00 étoiles
await tr.getModeration(4, 0)   // l'avis n° 4 : hidden = true, reason = 2 (données personnelles)
await tr.isModerator("0x70997970C51812dc3A010C7d01b50e0d17dc79C8")   // true (compte #1)
```

**Jouer l'attaquant qui contourne le site** (`NotBuyer`, `AlreadyReviewed`, `InvalidRating`, `NotAuthor`, `NotModerator`…, et une vraie transaction refusée de statut 0) : voir la section « Refus n° 4 » de [DEMO.md](DEMO.md).

**Falsifier la base, puis réparer** :

```bash
docker exec trustreview-db psql -U trustreview -d trustreview -c "UPDATE \"Review\" SET rating = 1, comment = 'Café infect' WHERE id = 1;"
# → page « Vérifier un avis » n° 1 : 2 écarts détectés
npm run indexer:rebuild
# → conforme
```

**Rejouer les refus et mesurer le gas** :

```bash
npm run blocs                              # chaînage, recalcul du hash d'un bloc, falsification, bloc de l'avis n° 1
npm run demo:refus                         # 10/10 tentatives refusées avec l'erreur attendue
npm --prefix blockchain run gas:report     # tableau du §12
npm test                                   # 39 + 30 tests
```
