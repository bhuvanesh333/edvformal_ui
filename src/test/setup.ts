// jsdom 26 lacks Blob.text/arrayBuffer; modern browsers implement both.
if (typeof window !== 'undefined') {
  if (!Blob.prototype.text)
    Object.defineProperty(Blob.prototype, 'text', {
      value: function (this: Blob) {
        return new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsText(this);
        });
      },
    });
  if (!Blob.prototype.arrayBuffer)
    Object.defineProperty(Blob.prototype, 'arrayBuffer', {
      value: function (this: Blob) {
        return new Promise<ArrayBuffer>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.onerror = () => reject(reader.error);
          reader.readAsArrayBuffer(this);
        });
      },
    });
}
