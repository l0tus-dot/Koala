# Standards de Koala

Validés le 22/12/2026. Une modification est gardée si aucun de ces standards ne recule.
Vitesse : deux essais identiques s'écartent d'environ 10 % ; un écart plus petit n'est pas un recul.

## Qualité

| Standard | Vérification | Cible |
|---|---|---|
| Configurations de référence inchangées ; toute commande modifiée est validée par l'auteur | `npm test` (`tests/reference/`) | 24 sur 24 |
| Aucun échec | `npm test`, `npm run check`, `npm run test:e2e` | 0 échec, 0 erreur de types, pas moins de tests |
| Commandes et alertes couvertes par les tests | `npm run test:coverage`, instructions de `src/generators` et `src/validation` | 99,0 % et 99,6 % au moins |
| Aucune perte de travail sans avertissement | un test par situation | toutes |
| Écrans couverts par les tests | `npm run test:coverage`, instructions de `src/ui` | 90 % au moins |

## Sécurité

| Standard | Vérification | Cible |
|---|---|---|
| Aucun envoi vers Internet | `tests/no-network.test.ts`, règle `connect-src 'none'` | aucun |
| Aucun mot de passe gardé par le navigateur | tests du brouillon, de l'annulation et du projet remplacé | aucun |
| Un fichier abîmé ou piégé est refusé ou nettoyé | `tests/persistence/file.test.ts` | tout cas connu est testé |
| Aucune faille connue dans ce qui est livré | `npm audit` | 0 livrée ; dans les outils, aucune grave |
| Avertissement partout où un mot de passe sort lisible | tests des messages | fichier, copie, .txt, impression |

## Performance

Processeur ralenti six fois, valeur du milieu de trois essais, sur l'ordinateur de l'auteur.

| Standard | Cible |
|---|---|
| Ouverture de Koala | 1 250 ms au plus |
| Affichage de l'exemple | 1 840 ms au plus |
| Réponse à une touche | 86 ms au plus |
| Ouverture du schéma | 1 150 ms au plus |
| Poids du fichier unique | 1 000 Ko au plus |
