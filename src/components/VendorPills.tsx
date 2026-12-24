/** The real products behind an abstraction — the names you'd say out loud. */
export function VendorPills({ vendors }: { vendors: string[] }) {
  return (
    <>
      {vendors.map((v) => (
        <span key={v} className="vendor-pill">
          {v}
        </span>
      ))}
    </>
  )
}
