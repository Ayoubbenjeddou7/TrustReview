# Guide de soutenance

Format imposé : **5 min de présentation, 5 min de démonstration, 5 min de questions**. Chaque membre parle et doit pouvoir expliquer le code de sa partie.

Pour le détail ligne par ligne (où se fait le hash, cycle de vie d'un avis, gas mesuré, 50 questions/réponses), voir [MAITRISER-LE-PROJET.md](MAITRISER-LE-PROJET.md).

## 1. Le projet en 30 secondes

> Sur les plateformes d'avis, c'est l'opérateur qui décide quels avis existent : il peut supprimer une critique, et n'importe qui peut écrire un faux avis. TrustReview met les règles dans un smart contract : **pas d'avis sans paiement réel, aucun avis supprimable, une modération collective et publique**. Le serveur n'est qu'une copie de la blockchain, et chacun peut vérifier depuis son navigateur que le site n'a rien modifié.

## 2. Répartition

| Membre | Partie | Fichiers à connaître | Slides |
|--------|--------|----------------------|--------|
| **Ayoub Ben Jeddou** | Smart contract + tests | `blockchain/contracts/TrustReview.sol`, `blockchain/test/TrustReview.test.ts`, `scripts/deploy.ts`, `seed.ts` | 5, 6, 7 |
| **Ahmed Ben Salem** | Backend : connexion par signature, indexeur, API, sécurité | `backend/src/chain/indexer/*`, `services/auth.service.ts`, `routes/index.ts`, `services/review.service.ts` | 3, 4, 8 |
| **Ala Eddine Karchoud** | Frontend + démonstration | `frontend/src/lib/useChainTx.ts`, `lib/wallet.tsx`, `lib/contract.ts`, `pages/Verify.tsx`, `pages/ShopPage.tsx` | 1, 2, 9, 10 |

## 3. Ce que chacun doit savoir expliquer

### Ayoub : le contrat

- **Les 4 structures** : `Shop`, `Product`, `Purchase`, `Review`, et `Moderation` pour chaque avis ou réponse.
- **Le parcours** : `applyShop` → `approveShop` (admin) → `addProduct` → `buy` (payable) → `writeReview` → `editReview` / `replyToReview` → `voteHide` / `voteRestore`.
- **Pourquoi `msg.value == price`** : le client paie exactement le prix ; si le commerçant change le prix entre-temps, la transaction échoue au lieu de prélever un autre montant.
- **Pull payment** : `buy` et `refund` n'envoient jamais d'ETH, ils créditent `pendingWithdrawals`. Seul `withdraw` transfère, dans l'ordre *vérifier → mettre à jour → transférer*, avec `nonReentrant`. Un destinataire qui refuse l'ETH ne bloque que lui-même (testé).
- **Quorum** : chaque contenu a un « tour » (`round`). Un vote est compté une fois par modérateur et par tour. À 2 votes, l'état bascule et un nouveau tour commence pour la décision inverse.
- **Modérateurs `immutable`** : fixés au déploiement, l'admin ne peut pas les changer pour censurer.
- **`Ownable2Step`** : le transfert du rôle admin se fait en 2 étapes (pas d'erreur de frappe fatale) ; `renounceOwnership` est désactivé.
- **Les erreurs personnalisées** (`error NotBuyer()`) : moins chères en gas qu'un `require` avec texte, et l'interface les traduit.
- **Événements** : un par opération métier ; l'indexeur s'en sert pour remplir la base.

### Ahmed : le backend

- **Rôle du backend** : recherche, statistiques, descriptions et logos, signalements, notifications. Il n'a **aucune clé** : il ne peut rien écrire sur la chaîne.
- **Connexion par signature** : nonce aléatoire valable 5 min, message lié au domaine et à la chaîne, `verifyMessage` (ECDSA, comme au chapitre 2), nonce « brûlé » de façon atomique (pas de rejeu), session JWT dans un cookie `httpOnly` + table `Session` (déconnexion = révocation réelle).
- **Rôles relus sur la chaîne** : admin = `owner()`, modérateur = `isModerator()`. Jamais pris dans la session.
- **Indexeur** : lit les événements par lots (`getLogs`), curseur en base, une transaction SQL par lot, verrou PostgreSQL, idempotent sur `(txHash, logIndex)`, détecte un redémarrage de la chaîne et un nouveau déploiement. C'est le **seul** à écrire les données on-chain en base.
- **`POST /transactions`** : le navigateur annonce un hash ; le backend vérifie qu'il vise notre contrat et vient du wallet connecté, puis déclenche une synchro. Il n'écrit rien lui-même.
- **Sécurité** : CSRF (en-tête obligatoire + `SameSite`), CORS limité, `helmet`, limites de débit, validation Zod, logo vérifié par ses octets (magic bytes).
- **Audit / reconstruction** : `GET /admin/audit` compare tout avec le contrat ; `npm run indexer:rebuild` reconstruit la base depuis les événements.

### Ala Eddine : le frontend et la démo

- **MetaMask** : la clé ne quitte jamais le wallet ; l'appli demande des signatures (connexion) et des transactions.
- **`useChainTx`** : une machine à états unique (*signature → envoyée → minée → synchronisée → confirmée / refusée*). « Envoyée » n'est jamais présenté comme un succès.
- **Refus du contrat dans le site** : avant d'envoyer, le wallet simule la transaction (estimation du gas). Si le contrat refuse, on décode le nom de l'erreur (`NotBuyer`, `SelfPurchase`…) et on l'affiche en français, sans rien envoyer. La plateforme n'a aucune page « de démo » : on montre les refus en utilisant le site comme un fraudeur (autre wallet, onglet resté ouvert) ou en appelant le contrat directement depuis la console Hardhat (voir [DEMO.md](DEMO.md)).
- **Vérifier un avis** : le navigateur appelle `getReview` directement sur le nœud, avec **sa propre copie** de l'adresse du contrat, et compare champ par champ avec l'API.
- **Données personnelles** : détection d'email / téléphone / lien avant l'envoi, compteur en octets UTF-8 (un « é » = 2 octets).

## 4. Questions probables du jury

**Pourquoi une blockchain et pas une base de données ?**
Parce que le problème est la confiance envers l'opérateur. Avec une base, l'opérateur peut supprimer ou modifier un avis sans laisser de trace. Ici, aucune fonction ne le permet, et tout le monde peut le vérifier. Si l'opérateur était digne de confiance, une base suffirait, comme on l'a vu en TD (exercice 5.3).

**Un commerçant peut-il quand même se faire de faux avis ?**
Pas avec son propre wallet (`SelfPurchase`). Avec d'autres wallets, oui : c'est une attaque Sybil (chapitre 5). On la rend coûteuse (2 % de commission par achat), limitée (30 jours entre deux avis d'un même wallet sur un commerce) et visible (montant affiché). Une identité forte (KYC) l'empêcherait, mais au prix de la vie privée.

**Que se passe-t-il si un client écrit un numéro de téléphone ?**
L'interface l'avertit avant l'envoi. S'il publie quand même, 2 modérateurs peuvent masquer l'avis : il disparaît du site et de la moyenne, mais reste dans le contrat. C'est la limite assumée du stockage on-chain ; en production, on stockerait le texte hors chaîne avec seulement son hash on-chain.

**Pourquoi stocker le texte on-chain ?**
Pour que même notre serveur ne puisse pas le faire disparaître. Avec seulement le hash, on prouverait qu'un avis a existé, mais on pourrait le cacher.

**Qui peut supprimer un avis ?**
Personne. Il n'y a pas de fonction de suppression ni de proxy pour remplacer le code. Le test « has no way to delete a review » le vérifie, et on peut lister toutes les fonctions du contrat en direct dans la console Hardhat (voir [DEMO.md](DEMO.md)).

**Et si les modérateurs s'entendent ?**
Il en faut 2 sur 3 : c'est une hypothèse de confiance, comme le quorum 2f+1 du PBFT. Leurs décisions sont publiques, attribuées et réversibles, et le texte n'est jamais effacé.

**Pourquoi l'admin ne choisit-il pas les modérateurs ?**
Sinon il pourrait nommer des modérateurs complaisants et censurer. Ils sont `immutable`, fixés au déploiement.

**Pourquoi le paiement n'est-il pas envoyé directement au commerçant ?**
*Pull payment* : si l'envoi échouait (destinataire qui refuse l'ETH), l'achat échouerait aussi. En créditant un solde, on évite ce blocage et la réentrance pendant l'achat.

**Qu'est-ce qui garantit la note moyenne ?**
Le contrat tient `ratingSum` et `visibleCount` et les met à jour à chaque avis, modification et décision de modération. La base n'en est qu'une copie, comparée par l'audit.

**Pourquoi Ethereum et pas Hyperledger Fabric ?**
Fabric (chapitre 6) convient à un consortium d'organisations identifiées. Ici, les participants sont des clients anonymes, et l'intérêt est justement que l'opérateur ne contrôle pas le registre. Une blockchain publique (en production, une couche 2 pour réduire le gas) est plus adaptée.

**Que se passe-t-il si votre serveur tombe ?**
Les avis restent dans le contrat ; la page de vérification lit le nœud directement. On perd seulement le confort (recherche, statistiques), et la base se reconstruit depuis les événements.

**Comment savez-vous que la base n'a pas été modifiée ?**
L'audit admin et la page *Vérifier un avis* comparent chaque champ avec le contrat. On le démontre en modifiant la base en direct.

**La connexion par signature, c'est sûr ?**
On signe un message à usage unique (nonce), lié au domaine, à la chaîne et à une date d'expiration. Le serveur retrouve l'adresse grâce à la signature ECDSA. Un message intercepté ne peut pas être réutilisé (nonce brûlé), et la signature ne coûte rien et ne déclenche aucune transaction.

**Que coûte un avis en gas ?**
Le stockage du texte est l'opération la plus chère (32 octets par emplacement de stockage). C'est pourquoi on limite à 500 octets, et pourquoi on viserait une couche 2 en production.

**Une transaction refusée coûte-t-elle quelque chose ?**
Oui : quand une transaction est minée puis annulée, les changements d'état sont annulés mais le gas consommé est payé (chapitre 4). Dans le site, MetaMask simule d'abord et évite l'envoi. Dans la console Hardhat, on peut envoyer une vraie transaction refusée : elle est minée avec le statut 0, environ 24 800 gas sont payés, et le nombre d'avis ne change pas.

**Quel consensus utilise votre prototype ?**
Le nœud Hardhat local mine instantanément, sans vrai consensus. Sur Ethereum, ce serait la preuve d'enjeu (validateurs, attestations, finalité après environ 2 époques). L'indexeur prévoit un nombre de confirmations configurable (`CONFIRMATIONS`).

**Le contrat est-il sûr contre la réentrance ?**
`buy` et `refund` n'envoient rien. `withdraw` remet le solde à zéro avant d'envoyer et utilise `nonReentrant`. Un test simule un attaquant qui rappelle `withdraw` depuis son `receive()` : l'appel imbriqué échoue et rien ne bouge.

## 5. Chiffres à retenir

- **39** tests du contrat, **30** tests du backend, **10** refus rejoués par `npm run demo:refus`.
- 2 % de commission, 90 jours pour noter, 7 jours pour modifier (une fois), 30 jours entre deux avis sur un même commerce, 30 jours pour rembourser, 500 octets par avis, quorum de 2 sur 3.
