const root = document.querySelector("#home-book-shelves");

if (root) {
  const api = import.meta.env.VITE_API_URL || "/api";

  function addShelf(title, eyebrow, books) {
    if (!books.length) return;
    const section = document.createElement("section");
    section.className = "home-book-shelf";
    const heading = document.createElement("div");
    heading.className = "home-shelf-heading";
    const copy = document.createElement("div");
    const label = document.createElement("p");
    label.className = "eyebrow";
    label.textContent = eyebrow;
    const titleElement = document.createElement("h2");
    titleElement.textContent = title;
    copy.append(label, titleElement);
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = "/collection.html";
    link.textContent = "Browse every title →";
    heading.append(copy, link);

    const row = document.createElement("div");
    row.className = "home-shelf-row";
    for (const book of books) {
      const card = document.createElement("a");
      card.className = "home-shelf-card";
      card.href = "/collection.html";
      const cover = document.createElement("div");
      cover.className = "home-shelf-cover";
      if (book.cover_image) {
        const image = document.createElement("img");
        image.src = book.cover_image;
        image.alt = `Cover of ${book.title}`;
        image.loading = "lazy";
        image.onerror = () => image.remove();
        cover.append(image);
      } else {
        cover.textContent = "📚";
      }
      const bookTitle = document.createElement("strong");
      bookTitle.textContent = book.title;
      const author = document.createElement("small");
      author.textContent = book.author;
      const availability = document.createElement("span");
      const ready = Number(book.available_copies) > 0 || ["digital", "both"].includes(book.book_type);
      availability.className = `home-shelf-availability ${ready ? "ready" : "checked-out"}`;
      availability.textContent = ready ? "Available" : "Checked out";
      card.append(cover, bookTitle, author, availability);
      row.append(card);
    }
    section.append(heading, row);
    root.append(section);
  }

  fetch(`${api}/books/featured`)
    .then(response => response.json().then(data => {
      if (!response.ok || !data.success) throw new Error(data.message || "Shelf data unavailable.");
      root.replaceChildren();
      addShelf("Trending Now", "BORROWED MOST THIS MONTH", data.trending || []);
      addShelf("Just Added", "NEW TO THE LIBRARY", data.justAdded || []);
      if (!root.children.length) root.remove();
    }))
    .catch(() => {
      root.innerHTML = "";
    });
}
