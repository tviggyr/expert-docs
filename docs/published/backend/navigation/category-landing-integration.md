# Expert_Navigation у Category Landing

## Призначення

Цей документ описує реалізоване підключення `Expert_Navigation` до
`Expert_CategoryLanding`. Воно готує дані для чинних Hyvä-карток категорії,
але provider не залежить від конкретного `.phtml` і може бути повторно
використаний іншим шаблоном.

Історичний локальний приклад профілювання: Magento Category ID `549`, Navigation Set ID `36`.

## Архітектура підключення

Для category з `page_layout = category_landing` плагін
`Expert\CategoryLanding\Plugin\Catalog\Model\AddCategoryLandingLayoutHandle`
додає handle `expert_category_landing`. Layout
`app/code/Expert/CategoryLanding/view/frontend/layout/expert_category_landing.xml`
створює блок `landing.child.categories` і передає до нього ViewModel
`Expert\CategoryLanding\ViewModel\CategoryLanding`. Блок використовує
`Expert_CategoryLanding::category/child-categories.phtml`.

`CategoryLanding::getChildCategoryItems()` отримує поточну Magento Category з
`current_category` Registry та викликає
`CategoryLandingNavigationProvider::getItems((int) $category->getId())`.
Provider використовує `CategoryNavigationReadInterface::getByCategoryId()` для
пошуку прив'язаного Set і дерева Items, а
`NavigationSetManagementInterface::get()` — для перевірки `is_enabled` Set.

```mermaid
flowchart TD
    A["Magento Category / current_category"] --> B["page_layout = category_landing"]
    B --> C["AddCategoryLandingLayoutHandle"]
    C --> D["handle expert_category_landing"]
    D --> E["CategoryLanding ViewModel"]
    E --> F["CategoryLandingNavigationProvider::getItems(categoryId)"]
    F --> G{"Set існує, увімкнений\nта має видимі Items?"}
    G -- Так --> H["CategoryNavigationReadInterface\nNavigation Set → Navigation Items"]
    H --> I["Пакетне збагачення Category / SEO Link"]
    I --> J["готові картки Navigation"]
    G -- Ні --> K["CategoryLanding::getActiveChildren()\nстандартні дочірні Magento Category"]
    J --> L["child-categories.phtml"]
    K --> L
```

Fallback спрацьовує, якщо Set не прив'язаний, вимкнений, порожній або після
підготовки не містить жодного відображуваного root item. У fallback лишається
наявна логіка `CategoryLanding`: активні прямі дочірні Magento categories.

Основні файли:

- `app/code/Expert/CategoryLanding/Plugin/Catalog/Model/AddCategoryLandingLayoutHandle.php`;
- `app/code/Expert/CategoryLanding/view/frontend/layout/expert_category_landing.xml`;
- `app/code/Expert/CategoryLanding/ViewModel/CategoryLanding.php`;
- `app/code/Expert/Navigation/Model/Frontend/CategoryLandingNavigationProvider.php`;
- `app/code/Expert/Navigation/Model/CategoryNavigationRead.php`;
- `app/code/Expert/CategoryLanding/view/frontend/templates/category/child-categories.phtml`.

## Контракт `CategoryLandingNavigationProvider`

Основний метод класу
`Expert\Navigation\Model\Frontend\CategoryLandingNavigationProvider`:

```php
/**
 * @return array<int, array{
 *     name: string,
 *     url: string,
 *     image_url: string,
 *     product_count: null,
 *     children: array<int, array{name: string, url: string}>
 * }>
 */
public function getItems(int $categoryId): array;
```

`$categoryId` — ID поточної Magento Category. Повертається масив root-карток;
порожній масив означає, що Category Landing має використати Magento fallback.
Це масиви, а не публічні DTO чи окремий PHP interface.
Provider також має `getRootCategoryIds()` для відповідності root-карток категоріям
і `getSourceCategoryIds()` для cache identities.

| Поле картки | Значення |
|---|---|
| `name` | Локалізований label Navigation Item. |
| `url` | URL Category або SEO Link для поточного Store View, після CityContext-обробки. |
| `image_url` | Custom image Navigation Item; якщо її немає — image source Category; інакше порожній рядок для наявного placeholder шаблону. |
| `product_count` | Завжди `null` для Navigation Provider; поточний шаблон тому показує «Усі товари» без числа. |
| `children` | Масив лише з `name` і `url` для відображення вкладених посилань. |

### Дерево, порядок і видимість

`CategoryNavigationReadInterface::getByCategoryId()` повертає дерево
`NavigationItemResponseInterface`. Воно будується у
`Expert\Navigation\Model\CategoryNavigationRead::buildTree()` з плоского
результату `NavigationTreeManagementInterface::getItemsBySet()`.

`NavigationStorage::getItemsBySet()` упорядковує рядки за
`parent_id ASC, position ASC, item_id ASC`; `buildTree()` і provider не
пересортовують їх. Root items — вузли з `parent_id = null`; вкладеність
зберігається через `getChildren()`.

Provider рекурсивно відкидає `getIsEnabled() === false`. Він не обходить дітей
вимкненого вузла, тому вимкнений батько приховує все піддерево. Якщо Category
або SEO Link не вдалося збагачити, або label порожній, сам item також не
потрапляє до результату разом зі своїм піддеревом.

### Локалізація та зображення

Label спочатку береться для поточного `StoreManagerInterface::getStore()->getId()`.
Якщо його немає або він порожній, provider використовує primary Ukrainian Store
View, визначений `NavigationItemLinkStoreResolver::localizedStoreIds()`.
Збереження Navigation Item уже вимагає український label; RU label не є
обов'язковим.

`NavigationItemResponseInterface::getImageUrl()` має пріоритет. Лише коли він
повертає `null`, provider використовує `Category::getImageUrl()` для джерела
`category`. Для `seo_link` fallback береться з thumbnail категорії selection,
якщо він доступний; інакше шаблон отримує порожній рядок для placeholder.

## URL, Store View та CityContext

### Category source

Provider пакетно завантажує всі використані Category через
`CategoryCollectionFactory`: поточний Store View, `thumbnail`, `is_active` та
`addUrlRewriteToResult()`. Неактивна Category або Category без `request_path`
не формує source і її Navigation Item не відображається.

Для кожної завантаженої Category URL формується з її `request_path` через
`UrlInterface::getDirectUrl()`. Це використовує rewrite поточного Store View,
тому UA/RU отримують свої canonical category paths.

### SEO Link source

Усі ID SEO Link отримуються одним викликом
`SeoLinkRegistryRepositoryInterface::getByIds()`. Provider приймає лише active
link з store-записом поточного `store_id`, що має
`SeoLinkStoreInterface::STATUS_READY` і непорожній URL. Відсутній, неактивний
або неготовий link не відображається.

### Міський контекст

`Expert_Navigation` не зберігає та не конструює міські URL. Після отримання
Category або SEO Link URL provider передає його в
`Expert\CityContext\Model\Url\CategoryCityUrlProcessor::processKnownCategoryUrl()`.
Цей метод застосовує вже чинний `CatalogCityMode`: додає URL key міста тільки
для city-category request і не дублює сегмент, якщо він вже присутній.

Звичайний `CategoryCityUrlProcessor::process()` сам підтверджує, що URL веде до
Category, через lookup URL rewrite. Такий виклик у циклі по картках створив би
per-item rewrite lookup. Provider уже пакетно збагачує Category sources, а для
SEO Link передає в CityContext URL, отриманий із пакетного registry lookup;
`processKnownCategoryUrl()` тому застосовується без повторного rewrite lookup.
Не замінюйте це
викликом per-item `CategoryNavigationItemLinksReadInterface::getLinks()` або
універсального URL resolver у шаблоні.

## Продуктивність

Профілювання виконано локально для Category ID `549` та Navigation Set `36`.
Вимірювався лише час `CategoryLandingNavigationProvider::getItems()`, а не
повний HTTP TTFB сторінки.

| Метрика | Результат |
|---|---:|
| Navigation Items у Set | 41 |
| UA | 16 root + 25 children |
| RU | 15 root + 25 children |
| SQL UA | 7 |
| SQL RU | 7 |
| Provider UA | 60.47 ms |
| Provider RU | 13.20 ms |
| Старий Magento source | 64 SQL, 175.86 ms |

У замірі UA/RU 7 SQL складаються з 5 запитів Navigation і 2 запитів Category;
SEO Link запитів не було, бо тестовий Set містив лише Category sources. Для
Set із SEO Link очікується один пакетний `getByIds()` для всіх унікальних ID, а
не один запит на item. Ці цифри є локальним профілем конкретного набору та не
описують повний рендер, FPC hit/miss, мережу або HTTP TTFB.

## Magento FPC та invalidation

`Expert\Navigation\Model\Cache\NavigationCategoryCacheInvalidator` реєструє
`Magento\Catalog\Model\Category::CACHE_TAG` для category, до якої прив'язаний
Set, dispatch-ить `clean_cache_by_tags` та очищає `CacheContext`.

Інвалідація викликається після успішних операцій:

- `NavigationSetManagement::createCategorySet()`, `update()`,
  `assignCategory()`, `unassignCategory()` і `deleteSet()`;
- `NavigationTreeManagement::createItem()`, `updateItem()`, `deleteItem()`,
  `moveItem()` і `reorderSiblings()`.

Для переприв'язки Set очищуються попередня і нова Category. Операції Main Menu
без category assignment не мають category tag для очищення.

CityContext не додає окремий cache context у provider. URL результат залежить
від city segment поточного request, тому cache-варіанти category page мають
відрізнятися request URL. Це архітектурне припущення не є повною перевіркою FPC:
потрібні окремі перевірки hit/miss та invalidation для кожного city URL у
production-конфігурації.

## Повторне використання `Expert_Navigation` у новому шаблоні

1. Отримайте поточну Magento Category з наявного контексту сторінки.
2. Інжектуйте `CategoryLandingNavigationProvider`; не викликайте REST endpoint.
3. Передайте ID Category у `getItems()` і передайте результат у новий `.phtml`.
4. Якщо результат порожній, явно використайте потрібний для нового шаблону
   Magento fallback.

Приклад для іншого ViewModel:

```php
use Expert\Navigation\Model\Frontend\CategoryLandingNavigationProvider;
use Magento\Catalog\Model\Category;

public function navigationCards(Category $category): array
{
    return $this->categoryLandingNavigationProvider->getItems((int) $category->getId());
}
```

Новий template повинен лише рендерити поля `name`, `url`, `image_url` і
`children`. Так зберігаються UA/RU fallback, пакетне збагачення sources,
CityContext і наявна FPC invalidation.

Залежності модулів уже задекларовані в:

- `app/code/Expert/CategoryLanding/etc/module.xml` → `Expert_Navigation`;
- `app/code/Expert/Navigation/etc/module.xml` → `Expert_CityContext`,
  `Expert_SeoLinks`, `Magento_Catalog`.

Не можна:

- робити self-call до `/V1/expert-navigation/...`;
- викликати SQL, `getLinks($itemId)` або URL resolver окремо для кожного item;
- дублювати CityContext URL-логіку в Navigation чи `.phtml`;
- копіювати бізнес-логіку provider у template.

Поточне обмеження: provider названий і має масивний формат саме для Category
Landing (`product_count` завжди `null`). Він не має нейтрального interface або
DTO, тому при появі кількох споживачів доцільно винести спільний presentation
contract, не дублюючи наявне збагачення sources.

## Відомі обмеження та непідтверджені сценарії

- `check_product_availability` зберігається в Navigation Item, але storefront
  provider його не застосовує.
- Batch path SEO Link реалізований, однак тестовий Set містив лише Category
  sources; фактичне відображення SEO Link у цьому Set не профілювалося.
- UA має 16 root items, а RU — 15. Конкретна причина відмінності для даних Set
  `36` окремо не підтверджувалася; документ не робить висновку лише з цієї
  метрики.
- Повний HTTP TTFB не вимірювався: є лише локальний час provider.
- Під час вузького PHPUnit запуску один тест нормалізації `menu.svg` не пройшов.
  Це не слід вважати результатом інтеграції без окремого baseline-підтвердження.
