import { expect, test, type Page } from "@playwright/test";

// 実データの駅ID（data/railway.json）
const SHINJUKU = "003700";
const AKASAKA_CHIYODA = "003822";

// 画面のエラー（例外）が起きたらテストを失敗させる
test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const panel = (page: Page) => page.locator("#panel");
const results = (page: Page) => page.getByRole("region", { name: "検索結果" });

async function searchFrom(page: Page, station: string, minutes: string) {
  await page.getByPlaceholder("駅名を入力（例: 東京）").first().fill(station);
  await page.getByRole("spinbutton").fill(minutes);
  await page.getByRole("button", { name: "行ける駅を探す" }).click();
}

test("駅と時間で検索すると、行ける駅が出て、出発駅は一覧に出ない", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "東京駅", "10");

  await expect(results(page)).toContainText("出発: 東京（10分以内）");
  const list = results(page).getByRole("listitem");
  await expect(list.filter({ hasText: /^神田/ })).toHaveCount(1);
  await expect(list.filter({ hasText: /^東京約/ })).toHaveCount(0);
  // 出発駅はピンで強調表示する
  await expect(page.getByTitle("出発駅: 東京")).toBeVisible();
  // 検索条件が URL に入る
  await expect(page).toHaveURL(/\?from=\d+&min=10$/);
});

test("駅を選ぶと経路が出て、ポップアップから再検索できる", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "東京", "10");

  await results(page).getByRole("button", { name: /^神田/ }).click();
  await expect(results(page)).toContainText("神田 までの経路");
  await expect(results(page)).toContainText("出発駅から:");

  await page.locator(".leaflet-popup").getByRole("button", { name: "ここから探す" }).click();
  await expect(results(page)).toContainText("出発: 神田（10分以内）");
});

test("同じ名前の駅は候補から選ぶ", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "赤坂", "10");

  await expect(panel(page)).toContainText("同じ名前の駅が複数あります");
  await page.getByRole("button", { name: "赤坂（東京地下鉄 9号線千代田線）" }).click();
  await expect(results(page)).toContainText("出発: 赤坂（東京地下鉄 9号線千代田線）");
});

test("入力が正しくないときはエラーを出す", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "存在しない駅", "10");
  await expect(panel(page).getByRole("alert")).toHaveText("出発駅が見つかりません");

  await searchFrom(page, "東京", "0");
  await expect(panel(page).getByRole("alert")).toContainText("1〜180 分");
  await expect(results(page)).toHaveCount(0);
});

test("共有された URL を開くと、待ち合わせの結果が出る", async ({ page }) => {
  await page.goto(`/?from=${SHINJUKU}&from2=${AKASAKA_CHIYODA}&min=15`);

  await expect(results(page)).toContainText("両方から15分以内");
  await expect(results(page)).toContainText(/待ち合わせできる駅（\d+駅）/);
  await expect(page.getByTitle("出発駅: 新宿")).toBeVisible();
  await expect(page.getByTitle(/^出発駅: 赤坂/)).toBeVisible();

  const first = results(page).getByRole("listitem").first().getByRole("button");
  await first.click();
  await expect(results(page)).toContainText("A から:");
  await expect(results(page)).toContainText("B から:");
});

test("不正な URL の値は無視する", async ({ page }) => {
  await page.goto("/?from=999999&min=20");
  await expect(results(page)).toHaveCount(0);
  await expect(page.getByPlaceholder("駅名を入力（例: 東京）")).toHaveValue("");
});

test("条件で行ける駅がないときは知らせる", async ({ page }) => {
  // 東新宿は地下鉄だけの駅なので、JR のみでは行ける駅がない
  await page.goto("/");
  await page.getByText("条件を変える").click();
  await page.getByRole("combobox", { name: /^路線/ }).selectOption("jr");
  await searchFrom(page, "東新宿", "10");

  await expect(results(page)).toContainText("この条件で行ける駅はありません");
  await expect(page).toHaveURL(/lines=jr/);
});

test.describe("現在地", () => {
  test.use({
    geolocation: { latitude: 35.6812, longitude: 139.7671 },
    permissions: ["geolocation"],
  });

  test("現在地から一番近い駅で検索する", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("spinbutton").fill("10");
    await page.getByRole("button", { name: /現在地から一番近い駅/ }).click();

    await expect(panel(page).getByRole("status")).toContainText("現在地から一番近い駅: 東京");
    await expect(results(page)).toContainText("出発: 東京（10分以内）");
  });
});
