
import "./PhotoCard.css"

export default function PhotoCard({photo}){
    return(
        <section className="photoCard-container">
        {photo.image && <img className="photoCard" src={photo.image} alt="" />}
        <div className="photoCard-text">
            <h3>{photo.title}</h3>
            {photo.description && <p>{photo.description}</p>}
        </div>
            
        
        </section>
    )
}