import { expect, test, type Page } from "@playwright/test";

// 画面のエラー（例外）が起きたらテストを失敗させる
test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const results = (page: Page) => page.locator("#results");
// Next.js の画面遷移の読み上げ用の要素も role="alert" なので、パネルの中だけを見る
const alert = (page: Page) => page.locator("[data-search-panel]").getByRole("alert");
const stationInput = (page: Page) => page.getByRole("combobox", { name: "出発駅" });

async function searchFrom(page: Page, station: string, minutes: string) {
  await stationInput(page).fill(station);
  await page.getByRole("spinbutton").fill(minutes);
  await page.getByRole("button", { name: "行ける駅を探す" }).click();
}

test("駅と時間で検索すると行ける駅が出て、出発駅は一覧に出ない", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "東京駅", "10");

  await expect(results(page)).toContainText("出発: 東京");
  await expect(results(page).getByRole("button", { name: /^神田/ })).toHaveCount(1);
  await expect(results(page).getByRole("button", { name: /^東京約/ })).toHaveCount(0);
});

test("ひらがなで入力すると候補が出て、選ぶとそのまま検索する", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("spinbutton").fill("10");
  await stationInput(page).fill("しんじゅく");

  const option = page.getByRole("option", { name: /^新宿/ }).first();
  await expect(option).toBeVisible();
  await stationInput(page).press("ArrowDown");
  await stationInput(page).press("Enter");

  await expect(stationInput(page)).toHaveValue("新宿");
  await expect(results(page)).toContainText("出発: 新宿");
});

test("駅を選ぶと、乗り換えを含む経路の内訳が出る", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "渋谷", "20");

  // 渋谷 →（副都心線）→ 明治神宮前で乗り換え →（千代田線）→ 代々木公園
  const station = results(page).getByRole("button", { name: /^代々木公園/ });
  await expect(station).toContainText("乗換1回");
  await station.click();
  await expect(station).toHaveAttribute("aria-expanded", "true");
  await expect(results(page)).toContainText("明治神宮前で乗り換え（+5分）");
  await expect(results(page)).toContainText("渋谷 → 明治神宮前（1駅）");

  // もう一度押すと閉じる
  await station.click();
  await expect(results(page)).not.toContainText("明治神宮前で乗り換え");
});

test("同じ名前の駅は候補から選ぶ", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "赤坂", "10");

  await expect(page.getByText("同じ名前の駅が複数あります")).toBeVisible();
  await page.getByRole("button", { name: "赤坂（東京地下鉄 9号線千代田線）" }).click();
  await expect(results(page)).toContainText("出発: 赤坂（東京地下鉄 9号線千代田線）");
});

test("入力が正しくないときはエラーを出す", async ({ page }) => {
  await page.goto("/");
  await searchFrom(page, "存在しない駅", "10");
  await expect(alert(page)).toHaveText("駅が見つかりません");

  await searchFrom(page, "", "10");
  await expect(alert(page)).toHaveText("駅名を入力してください");

  await searchFrom(page, "東京", "0");
  await expect(alert(page)).toHaveText("時間は 1〜180 分で指定してください");
  await expect(results(page)).toHaveCount(0);
});

test("条件を変えると、乗り換え時間と使う路線が変わる", async ({ page }) => {
  await page.goto("/");
  await page.getByText("条件を変える").click();
  await page.getByRole("combobox", { name: "乗り換え1回" }).selectOption("10");
  await page.getByRole("combobox", { name: "路線" }).selectOption("jr");
  await searchFrom(page, "東京", "15");

  // JR のみなので、地下鉄だけの駅（大手町）は出ない
  await expect(results(page).getByRole("button", { name: /^神田/ })).toHaveCount(1);
  await expect(results(page).getByRole("button", { name: /^大手町/ })).toHaveCount(0);
  await expect(page.getByText(/乗り換え1回につき\s*10\s*分を加算/)).toBeVisible();
});

test.describe("現在地", () => {
  // 新宿駅の近く
  test.use({
    geolocation: { latitude: 35.6905, longitude: 139.7005 },
    permissions: ["geolocation"],
  });

  test("現在地から一番近い駅を出発駅にして探す", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "現在地から一番近い駅を出発駅にして探す" }).click();

    await expect(stationInput(page)).toHaveValue("新宿");
    await expect(page.getByRole("status")).toContainText("現在地から一番近い駅: 新宿");
    await expect(results(page)).toContainText("出発: 新宿");
  });
});

test("パネルを閉じて地図を広く見られる", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "閉じる" });
  await toggle.click();
  await expect(stationInput(page)).toBeHidden();
  await page.getByRole("button", { name: "開く" }).click();
  await expect(stationInput(page)).toBeVisible();
});
