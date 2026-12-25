import { expect, test, type Page } from "@playwright/test";

const TILE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.beforeEach(async ({ page }) => {
  // 画面のエラー（例外）が起きたらテストを失敗させる
  page.on("pageerror", (error) => {
    throw error;
  });
  // 地図の画像は、OpenStreetMap のサーバーに取りに行かずに、ダミーを返す
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ contentType: "image/png", body: TILE }),
  );
  await page.goto("./");
});

const panel = (page: Page) => page.locator("[data-search-panel]");
const results = (page: Page) => page.locator("#results");
const resultButton = (page: Page, name: string) =>
  results(page).getByRole("button", { name: new RegExp(`^${name} 約`) });
// Next.js の画面遷移の読み上げ用の要素も role="alert" なので、パネルの中だけを見る
const alert = (page: Page) => panel(page).getByRole("alert");
const stationInput = (page: Page) => page.getByRole("combobox", { name: "出発駅" });

async function searchFrom(page: Page, station: string, minutes: string) {
  await stationInput(page).fill(station);
  await page.getByRole("spinbutton").fill(minutes);
  await page.getByRole("button", { name: "行ける駅を探す" }).click();
}

test("駅と時間で検索すると、行ける駅が出る（出発駅は一覧に出ない）", async ({ page }) => {
  await searchFrom(page, "東京駅", "10");

  await expect(results(page)).toContainText("出発: 東京・10分以内");
  await expect(resultButton(page, "神田")).toHaveCount(1);
  await expect(resultButton(page, "東京")).toHaveCount(0);
  await expect(page.getByText("出発：東京")).toBeVisible(); // 地図の上の印
});

test("ひらがなで入力すると候補が出て、選ぶとそのまま検索する", async ({ page }) => {
  await stationInput(page).fill("しんじゅく");
  await expect(page.getByRole("option", { name: /^新宿/ }).first()).toBeVisible();
  await stationInput(page).press("ArrowDown");
  await stationInput(page).press("Enter");

  await expect(stationInput(page)).toHaveValue("新宿");
  await expect(results(page)).toContainText("出発: 新宿");
});

test("候補を選ばなくても、読み仮名や表記の違いのままで検索できる", async ({ page }) => {
  await searchFrom(page, "うえの", "10");
  await expect(results(page)).toContainText("出発: 上野");
  await searchFrom(page, "霞が関", "10");
  await expect(page.getByText("同じ名前の駅が複数あります")).toBeVisible(); // 東京と埼玉の霞ヶ関
});

test("駅を選ぶと、乗り換え・徒歩・直通運転を含む経路が出る", async ({ page }) => {
  await searchFrom(page, "大宮", "40");
  const shiki = resultButton(page, "志木");
  await expect(shiki).toContainText("乗換2回");
  await shiki.click();
  await expect(shiki).toHaveAttribute("aria-expanded", "true");
  await expect(results(page)).toContainText("武蔵浦和で乗り換え（+5分）");
  await expect(results(page)).toContainText("徒歩北朝霞 → 朝霞台（約2分）");

  // もう一度押すと閉じる
  await shiki.click();
  await expect(results(page)).not.toContainText("武蔵浦和で乗り換え");

  await searchFrom(page, "渋谷", "60");
  await resultButton(page, "川越市").click();
  await expect(results(page)).toContainText("和光市から直通運転");
});

test("地図の駅を押すと、その駅の経路が出る", async ({ page }) => {
  await searchFrom(page, "東京", "10");
  // 一覧で駅を選んで地図上の位置を調べ、選択をやめてから、地図のその位置を押す
  const kanda = resultButton(page, "神田");
  await kanda.click();
  const goal = page.locator(".leaflet-route-points-pane path[stroke='black'][fill='#dc2626']");
  const box = (await goal.boundingBox())!;
  await kanda.click();
  await expect(goal).toHaveCount(0);

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(kanda).toHaveAttribute("aria-expanded", "true");
  const popup = page.locator(".leaflet-popup");
  await expect(popup).toContainText("神田");

  // 一覧で選択をやめると、吹き出しも消える
  await kanda.click();
  await expect(popup).toHaveCount(0);
});

test("同じ名前の駅や、名前の途中までの入力は、候補から選ぶ", async ({ page }) => {
  await searchFrom(page, "赤坂", "10");
  await expect(page.getByText("同じ名前の駅が複数あります")).toBeVisible();
  await page.getByRole("button", { name: "赤坂（東京メトロ千代田線）" }).click();
  await expect(results(page)).toContainText("出発: 赤坂（東京メトロ千代田線）");

  await searchFrom(page, "ひばり", "10");
  await expect(alert(page)).toContainText("近い名前の駅から選んでください");
  await page.getByRole("button", { name: /^ひばりヶ丘/ }).click();
  await expect(results(page)).toContainText("出発: ひばりヶ丘");
});

test("入力が正しくないときや、行ける駅がないときは、理由を出す", async ({ page }) => {
  await searchFrom(page, "存在しない駅", "10");
  await expect(alert(page)).toContainText("駅が見つかりません");

  await searchFrom(page, "", "10");
  await expect(alert(page)).toHaveText("駅名を入力してください");

  await searchFrom(page, "東京", "0");
  await expect(alert(page)).toHaveText("時間は 1〜180 分で指定してください");
  await expect(results(page)).toHaveCount(0);

  await searchFrom(page, "奥多摩", "1");
  await expect(results(page)).toContainText("この条件で行ける駅はありません");
});

test("条件を変えると、乗り換え時間と使う路線が変わる", async ({ page }) => {
  await page.getByText("条件を変える").click();
  await page.getByRole("combobox", { name: "乗り換え1回" }).selectOption("10");
  await page.getByRole("combobox", { name: "路線" }).selectOption("jr");
  await searchFrom(page, "東京", "15");

  // JR のみなので、地下鉄だけの駅（大手町）は出ない
  await expect(results(page)).toContainText("JR のみ");
  await expect(resultButton(page, "神田")).toHaveCount(1);
  await expect(resultButton(page, "大手町")).toHaveCount(0);
  await expect(page.getByText(/乗り換え1回につき\s*10\s*分を加算/)).toBeVisible();
});

test("SNS のプレビュー画像の URL が、実際にある画像を指している", async ({ page, request }) => {
  const url = await page.locator('meta[property="og:image"]').getAttribute("content");
  // 公開先のドメインはビルドのときに決まるので、パスだけを確かめる
  const image = await request.get(new URL(url ?? "").pathname);
  expect(image.headers()["content-type"]).toBe("image/jpeg");
});

test.describe("現在地", () => {
  // 新宿駅の近く
  test.use({
    geolocation: { latitude: 35.6905, longitude: 139.7005 },
    permissions: ["geolocation"],
  });

  test("現在地から一番近い駅を出発駅にして探す", async ({ page }) => {
    await page.getByRole("button", { name: "現在地から一番近い駅を出発駅にして探す" }).click();

    await expect(stationInput(page)).toHaveValue("新宿");
    await expect(page.getByRole("status")).toContainText("現在地から一番近い駅: 新宿");
    await expect(results(page)).toContainText("出発: 新宿");
  });
});

test.describe("スマホ", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("検索するとキーボードが閉じ、結果と経路が検索パネルに隠れない位置に出る", async ({ page }) => {
    await page.getByRole("spinbutton").fill("20");
    await stationInput(page).fill("渋谷");
    await stationInput(page).press("Enter");
    await expect(results(page)).toContainText("出発: 渋谷");
    await expect(stationInput(page)).not.toBeFocused();
    const start = page.getByText("出発：渋谷");
    const isBelowPanel = async () => {
      const [mark, search] = [await start.boundingBox(), await panel(page).boundingBox()];
      return mark!.y > search!.y + search!.height && mark!.y + mark!.height < 844;
    };
    await expect.poll(isBelowPanel).toBe(true);
    await resultButton(page, "中目黒").click();
    await expect(results(page)).toContainText("渋谷 → 中目黒");
    await expect.poll(isBelowPanel).toBe(true);
  });

  test("パネルを閉じて地図を広く見られる", async ({ page }) => {
    // iPhone は、文字が 16px より小さい入力欄を押すと画面を拡大してしまう
    await expect(stationInput(page)).toHaveCSS("font-size", "16px");
    await page.getByRole("button", { name: "閉じる" }).click();
    await expect(stationInput(page)).toBeHidden();
    await page.getByRole("button", { name: "開く" }).click();
    await expect(stationInput(page)).toBeVisible();
  });
});
